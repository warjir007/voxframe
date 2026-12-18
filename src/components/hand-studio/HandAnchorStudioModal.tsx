/**
 * Hand anchor studio composition root.
 *
 * Wires state/effect hooks (all called before the closed-modal early
 * return, exactly as in the pre-split component), then the plain action
 * factories, and composes the header/stage/inspector panels inside the
 * original modal, workspace, stage and SVG wrappers. DOM structure,
 * classes and mobile-first behaviour are unchanged.
 */
import React, { useState } from 'react';
import { Hand } from 'lucide-react';
import { CANVAS_SIZE } from './constants';
import { clampRange } from './helpers';
import { VF_STUDIO_CSS } from './studioCss';
import type { HandAnchorStudioModalProps, HandSide, HandPointId } from './types';

import { useHandFadeControls } from './hooks/useHandFadeControls';
import { useHandSelectionState } from './hooks/useHandSelectionState';
import { useHandStageRefs } from './hooks/useHandStageRefs';
import { useHandDerivedState } from './hooks/useHandDerivedState';
import { useHandViewportEffects } from './hooks/useHandViewportEffects';
import { useHandPointEditing } from './hooks/useHandPointEditing';
import { useHandStageInteractions } from './hooks/useHandStageInteractions';
import { createHandCapsuleGeometry } from './hooks/createHandCapsuleGeometry';
import { createFingerPlacementActions } from './hooks/createFingerPlacementActions';
import { createAiHandRefineAction } from './hooks/createAiHandRefineAction';
import { createHandPoseActions } from './hooks/createHandPoseActions';
import { createHandLifecycleActions } from './hooks/createHandLifecycleActions';
import { HandStudioHeader } from './panels/HandStudioHeader';
import { StagePlaceControls } from './panels/StagePlaceControls';
import { StageFadeControls } from './panels/StageFadeControls';
import { ForearmGuideLayer } from './panels/ForearmGuideLayer';
import { CapsulePreviewLayer } from './panels/CapsulePreviewLayer';
import { PalmRadiusRing } from './panels/PalmRadiusRing';
import { FingerBoneChains } from './panels/FingerBoneChains';
import { PalmCenterHandle } from './panels/PalmCenterHandle';
import { WristHandle } from './panels/WristHandle';
import { PrecisionNudgeBar } from './panels/PrecisionNudgeBar';
import { InspectorStateSection } from './panels/InspectorStateSection';
import { CapsuleGeometrySection } from './panels/CapsuleGeometrySection';
import { FingerCountSection } from './panels/FingerCountSection';
import { PoseCurlControls } from './panels/PoseCurlControls';
import { JointAngleSliders } from './panels/JointAngleSliders';
import { KeypointTableSection } from './panels/KeypointTableSection';

export const HandAnchorStudioModal: React.FC<HandAnchorStudioModalProps> = ({
  isOpen,
  onClose,
  initialSide = 'right',
  bodyRig,
  landmarks,
  sourceCanvas,
  portraitSrc,
  speciesOrLabel,
  onChangeBodyRig,
  fadeMode: fadeModeProp,
  fadeProtagonist: fadeProtagonistProp,
  protagonistOpacity: protagonistOpacityProp,
  anchorOpacity: anchorOpacityProp,
  onSetFadeMode,
  onToggleFadeProtagonist,
  onChangeProtagonistOpacity,
  onChangeAnchorOpacity,
  modalBorderTransparency,
}) => {
  const [side, setSide] = useState<HandSide>(initialSide);

  const {
    isFadedSubject,
    isFadedAnchors,
    currentOpacity,
    currentAnchorOpacity,
    setMode,
    handleCycleFade,
    handleOpacityChange,
    handleAnchorOpacityChange,
  } = useHandFadeControls({
    fadeModeProp,
    fadeProtagonistProp,
    protagonistOpacityProp,
    anchorOpacityProp,
    onSetFadeMode,
    onToggleFadeProtagonist,
    onChangeProtagonistOpacity,
    onChangeAnchorOpacity,
  });

  const {
    selectedPoint,
    setSelectedPoint,
    fingerFilter,
    setFingerFilter,
    jointAngleFilter,
    setJointAngleFilter,
    rigidHandMove,
    setRigidHandMove,
    wristSoloMove,
    setWristSoloMove,
    chainFollow,
    setChainFollow,
    showCapsulePreview,
    setShowCapsulePreview,
    showJointLabels,
    setShowJointLabels,
    nudgeStep,
    setNudgeStep,
    zoom,
    setZoom,
    pan,
    setPan,
    squareSizePx,
    setSquareSizePx,
    placingStep,
    setPlacingStep,
    placingFinger,
    setPlacingFinger,
    placingWristPt,
    setPlacingWristPt,
    isAiRefining,
    setIsAiRefining,
    actionNotice,
    setActionNotice,
    activePlacingFingerId,
    currentPlacingFingerMeta,
    isPlacingFinger,
  } = useHandSelectionState();

  const {
    initialSnapshotRef,
    nativeImgRef,
    previewCanvasRef,
    stageContainerRef,
    svgRef,
    dragRef,
  } = useHandStageRefs();

  const {
    armKey,
    handVisKey,
    arm,
    isLeft,
    isViewerLeft,
    handKeypoints,
    palmCenter,
    curls,
    fingerJointAngles,
    hasPoseOffset,
    thumbSideSign,
    posedHandKeypoints,
    handRadius,
    forearmWidth,
    sleeveLengthRatio,
    enabledFingersMap,
    enabledFingerMeta,
    activeFingerCount,
    leftViewerHint,
    rightViewerHint,
  } = useHandDerivedState({
    bodyRig,
    side,
  });

  const {
    latestRef,
    focusOnHand,
  } = useHandViewportEffects({
    isOpen,
    initialSide,
    bodyRig,
    sourceCanvas,
    portraitSrc,
    onChangeBodyRig,
    side,
    setSide,
    setSelectedPoint,
    rigidHandMove,
    wristSoloMove,
    chainFollow,
    setZoom,
    setPan,
    setSquareSizePx,
    setPlacingStep,
    setPlacingWristPt,
    setActionNotice,
    initialSnapshotRef,
    nativeImgRef,
    previewCanvasRef,
    stageContainerRef,
    armKey,
    arm,
    handKeypoints,
    palmCenter,
  });

  const {
    updateArm,
    getPointValue,
    moveHandPoint,
  } = useHandPointEditing({
    side,
    arm,
    handKeypoints,
    palmCenter,
    latestRef,
  });

  const {
    clientToCanvasPt,
  } = useHandStageInteractions({
    isOpen,
    onClose,
    handleCycleFade,
    selectedPoint,
    nudgeStep,
    setPan,
    squareSizePx,
    placingStep,
    setPlacingStep,
    setPlacingWristPt,
    svgRef,
    dragRef,
    latestRef,
    updateArm,
    getPointValue,
    moveHandPoint,
  });

  if (!isOpen) return null;

  const {
    isHandVisible,
    axisUx,
    axisUy,
    handAxisAngleDeg,
    capsuleCenter,
    capsuleHalfLen,
    invScale,
    handHitR,
    selectedCoord,
    handThemeColor,
  } = createHandCapsuleGeometry({
    bodyRig,
    selectedPoint,
    zoom,
    squareSizePx,
    handVisKey,
    arm,
    isLeft,
    handKeypoints,
    palmCenter,
    handRadius,
    enabledFingerMeta,
    getPointValue,
  });

  const {
    handleStartPlaceFinger,
    handleStageClickForPlace,
  } = createFingerPlacementActions({
    setSelectedPoint,
    setFingerFilter,
    setZoom,
    placingStep,
    setPlacingStep,
    placingFinger,
    setPlacingFinger,
    placingWristPt,
    setPlacingWristPt,
    setActionNotice,
    activePlacingFingerId,
    isPlacingFinger,
    arm,
    isLeft,
    isViewerLeft,
    palmCenter,
    updateArm,
    clientToCanvasPt,
  });

  const {
    handleAiZoomRefineHand,
  } = createAiHandRefineAction({
    sourceCanvas,
    speciesOrLabel,
    setIsAiRefining,
    setActionNotice,
    nativeImgRef,
    previewCanvasRef,
    arm,
    isLeft,
    isViewerLeft,
    handKeypoints,
    palmCenter,
    handRadius,
    enabledFingersMap,
    enabledFingerMeta,
    activeFingerCount,
    updateArm,
  });

  const {
    handleApplyPosePreset,
    handleFingerCurlChange,
    handleJointAngleChange,
    handleResetJointAngles,
    handleAutoFit21Pts,
    handleFlipThumbSide,
  } = createHandPoseActions({
    setActionNotice,
    arm,
    isLeft,
    isViewerLeft,
    handKeypoints,
    palmCenter,
    curls,
    handRadius,
    updateArm,
    axisUx,
    axisUy,
  });

  const {
    handleMirrorToOppositeHand,
    handleResetCurrentHand,
    handleRevertModalChanges,
    handleSwitchSide,
    handleSetFingerCount,
    handleToggleDigit,
    keypointRows,
  } = createHandLifecycleActions({
    bodyRig,
    landmarks,
    onChangeBodyRig,
    setSide,
    selectedPoint,
    setSelectedPoint,
    fingerFilter,
    setFingerFilter,
    jointAngleFilter,
    setJointAngleFilter,
    setPlacingStep,
    placingFinger,
    setPlacingFinger,
    setPlacingWristPt,
    setActionNotice,
    isPlacingFinger,
    initialSnapshotRef,
    armKey,
    handVisKey,
    isLeft,
    curls,
    fingerJointAngles,
    handRadius,
    forearmWidth,
    sleeveLengthRatio,
    enabledFingersMap,
    focusOnHand,
    updateArm,
  });

  return (
    <div
      data-studio-modal="hand"
      className="vf-studio fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-0 backdrop-blur-xs sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Hand Anchor Configuration Studio · 手部锚点精调"
    >
      <style>{VF_STUDIO_CSS}</style>
      <div
        className="flex h-[100dvh] max-h-[100dvh] sm:h-full sm:max-h-[92dvh] w-full max-w-7xl flex-col overflow-hidden rounded-none sm:rounded-xl bg-white shadow-2xl"
        style={{
          border: (modalBorderTransparency ?? 0.15) >= 0.95
            ? 'none'
            : `1px solid rgba(255, 255, 255, ${Math.max(0.02, 0.28 * (1 - (modalBorderTransparency ?? 0.15)))})`,
        }}
      >
        {/* Top Bar */}
        <HandStudioHeader
          onClose={onClose}
          side={side}
          leftViewerHint={leftViewerHint}
          rightViewerHint={rightViewerHint}
          handleRevertModalChanges={handleRevertModalChanges}
          handleSwitchSide={handleSwitchSide}
        />

        {/* Main 2-Column Workspace */}
        <div className="vf-hand-workspace flex min-h-0 flex-1 flex-col overflow-hidden lg:grid lg:grid-cols-12">
          {/* Left: Interactive Zoomed Viewport */}
          <div className="vf-hand-left flex shrink-0 flex-col bg-slate-950 lg:min-h-0 lg:col-span-7">
            {/* Stage Controls */}
            <div className="vf-chiprow vf-scroll flex flex-nowrap sm:flex-wrap items-center justify-between gap-2 overflow-x-auto no-scrollbar border-b border-slate-800 bg-slate-900 px-3 py-2 text-xs text-slate-200">
              <StagePlaceControls
                bodyRig={bodyRig}
                side={side}
                zoom={zoom}
                setZoom={setZoom}
                setPan={setPan}
                placingStep={placingStep}
                setPlacingStep={setPlacingStep}
                placingFinger={placingFinger}
                setPlacingWristPt={setPlacingWristPt}
                setActionNotice={setActionNotice}
                activePlacingFingerId={activePlacingFingerId}
                currentPlacingFingerMeta={currentPlacingFingerMeta}
                isPlacingFinger={isPlacingFinger}
                enabledFingerMeta={enabledFingerMeta}
                focusOnHand={focusOnHand}
                handleStartPlaceFinger={handleStartPlaceFinger}
              />

              <StageFadeControls
                isFadedSubject={isFadedSubject}
                isFadedAnchors={isFadedAnchors}
                currentOpacity={currentOpacity}
                currentAnchorOpacity={currentAnchorOpacity}
                setMode={setMode}
                handleOpacityChange={handleOpacityChange}
                handleAnchorOpacityChange={handleAnchorOpacityChange}
                rigidHandMove={rigidHandMove}
                setRigidHandMove={setRigidHandMove}
                chainFollow={chainFollow}
                setChainFollow={setChainFollow}
                showCapsulePreview={showCapsulePreview}
                setShowCapsulePreview={setShowCapsulePreview}
                showJointLabels={showJointLabels}
                setShowJointLabels={setShowJointLabels}
              />
            </div>

            {/* Zoomable Pixel-Exact 1:1 Square Canvas */}
            <div
              ref={stageContainerRef}
              onWheel={(e) => {
                e.preventDefault();
                const delta = e.deltaY < 0 ? 0.35 : -0.35;
                setZoom((z) => clampRange(Math.round((z + delta) * 10) / 10, 1, 6));
              }}
              onPointerDown={(e) => {
                if (e.button !== 0 || placingStep !== 'idle') return;
                dragRef.current = {
                  kind: 'pan',
                  pointerId: e.pointerId,
                  startClientX: e.clientX,
                  startClientY: e.clientY,
                  startPanX: pan.x,
                  startPanY: pan.y,
                };
              }}
              className="vf-hand-stage relative flex h-[34dvh] min-h-[200px] max-h-[340px] sm:h-[42dvh] sm:max-h-[420px] lg:h-auto lg:min-h-0 lg:max-h-none lg:flex-1 items-center justify-center overflow-hidden bg-slate-950 p-2.5 sm:p-3 select-none cursor-grab active:cursor-grabbing"
            >
              {placingStep !== 'idle' && (
                <div className="pointer-events-none absolute top-3 left-1/2 z-20 -translate-x-1/2 rounded-lg border border-emerald-400/50 bg-slate-900/95 px-3.5 py-1.5 text-xs font-semibold text-emerald-200 shadow-lg whitespace-nowrap">
                  {placingStep === 'wrist'
                    ? '1/2 点击图像中的真实手腕折痕中心（Esc 取消）'
                    : placingStep === 'tip'
                      ? '2/2 点击中指指尖或手掌最前端'
                      : placingStep === 'fingerMcp' || placingStep === 'pinkyMcp'
                        ? `1/2 点击${currentPlacingFingerMeta.zhLabel}根部关节 (${currentPlacingFingerMeta.label} MCP · Esc 取消)`
                        : `2/2 点击${currentPlacingFingerMeta.zhLabel}指尖 (${currentPlacingFingerMeta.label} Tip)`}
                </div>
              )}

              <div
                className="relative shrink-0 rounded-lg border border-slate-800 bg-slate-900 shadow-inner"
                style={{
                  width: `${squareSizePx}px`,
                  height: `${squareSizePx}px`,
                  transform: `translate(${pan.x}%, ${pan.y}%) scale(${zoom})`,
                  transformOrigin: 'center center',
                }}
              >
                <canvas
                  ref={previewCanvasRef}
                  width={CANVAS_SIZE}
                  height={CANVAS_SIZE}
                  style={{
                    opacity: isFadedSubject ? currentOpacity : 1,
                    filter: isFadedSubject
                      ? `saturate(${Math.max(0.4, currentOpacity * 1.2)}) brightness(${Math.min(1, 0.75 + currentOpacity * 0.25)})`
                      : isFadedAnchors
                        ? `contrast(${(1.06 + (1 - currentAnchorOpacity) * 0.08).toFixed(2)}) brightness(${(0.96 - (1 - currentAnchorOpacity) * 0.08).toFixed(2)}) saturate(1.06)`
                        : undefined,
                    transition: 'opacity 150ms ease-out, filter 150ms ease-out',
                  }}
                  className="block h-full w-full pointer-events-none rounded-lg"
                />

                <svg
                  ref={svgRef}
                  viewBox={`0 0 ${CANVAS_SIZE} ${CANVAS_SIZE}`}
                  preserveAspectRatio="none"
                  onPointerDown={handleStageClickForPlace}
                  onPointerDownCapture={(e) => {
                    if (placingStep !== 'idle' || e.button !== 0 || dragRef.current) return;
                    const svg = svgRef.current;
                    if (!svg) return;
                    const target = e.target as Element | null;
                    const hitEl = target?.closest?.('[data-vf-hand]') ?? null;
                    if (!hitEl) return;
                    const rect = svg.getBoundingClientRect();
                    if (rect.width <= 0) return;
                    let bestEl: Element | null = null;
                    let bestDist = e.pointerType === 'mouse' ? 24 : 28;
                    svg.querySelectorAll('[data-vf-hand]').forEach((el) => {
                      const d = (el as HTMLElement).dataset;
                      const ax = Number(d.vfX);
                      const ay = Number(d.vfY);
                      if (!Number.isFinite(ax) || !Number.isFinite(ay)) return;
                      const dist = Math.hypot(
                        e.clientX - (rect.left + (ax / 1000) * rect.width),
                        e.clientY - (rect.top + (ay / 1000) * rect.height)
                      );
                      if (dist < bestDist) {
                        bestDist = dist;
                        bestEl = el;
                      }
                    });
                    if (!bestEl || bestEl === hitEl) return;
                    const id = (bestEl as HTMLElement).dataset.vfHand as HandPointId;
                    e.preventDefault();
                    e.stopPropagation();
                    setSelectedPoint(id);
                    dragRef.current = {
                      kind: 'point',
                      id,
                      pointerId: e.pointerId,
                      lastPt: { ...getPointValue(id) },
                    };
                  }}
                  className={`absolute inset-0 h-full w-full touch-none overflow-visible ${
                    placingStep !== 'idle' ? 'cursor-crosshair' : ''
                  }`}
                >
                  {placingWristPt &&
                    (placingStep === 'tip' ||
                      placingStep === 'fingerTip' ||
                      placingStep === 'pinkyTip') && (
                      <circle
                        cx={placingWristPt.x}
                        cy={placingWristPt.y}
                        r={7 * invScale}
                        fill={
                          placingStep === 'tip'
                            ? '#10b981'
                            : currentPlacingFingerMeta.color
                        }
                        stroke="#ffffff"
                        strokeWidth={2 * invScale}
                        pointerEvents="none"
                      />
                    )}

                  <g opacity={isFadedAnchors ? currentAnchorOpacity : 1}>
                  {/* Forearm reference guide */}
                  <ForearmGuideLayer
                    arm={arm}
                    palmCenter={palmCenter}
                    invScale={invScale}
                    handThemeColor={handThemeColor}
                  />

                  {/* Hand Cutout / Erase Capsule + Finger Bone Envelope Preview */}
                  <CapsulePreviewLayer
                    showCapsulePreview={showCapsulePreview}
                    arm={arm}
                    handKeypoints={handKeypoints}
                    handRadius={handRadius}
                    forearmWidth={forearmWidth}
                    enabledFingerMeta={enabledFingerMeta}
                    handAxisAngleDeg={handAxisAngleDeg}
                    capsuleCenter={capsuleCenter}
                    capsuleHalfLen={capsuleHalfLen}
                    invScale={invScale}
                    handThemeColor={handThemeColor}
                  />

                  {/* Draggable Palm Radius Ring + Outer Handle */}
                  <PalmRadiusRing
                    placingStep={placingStep}
                    dragRef={dragRef}
                    palmCenter={palmCenter}
                    handRadius={handRadius}
                    invScale={invScale}
                    handHitR={handHitR}
                    handThemeColor={handThemeColor}
                  />

                  {/* Active Finger Bone Chains & Interactive Keypoints (focused finger rendered last & highlighted) */}
                  <FingerBoneChains
                    selectedPoint={selectedPoint}
                    setSelectedPoint={setSelectedPoint}
                    fingerFilter={fingerFilter}
                    showJointLabels={showJointLabels}
                    placingStep={placingStep}
                    dragRef={dragRef}
                    handKeypoints={handKeypoints}
                    hasPoseOffset={hasPoseOffset}
                    posedHandKeypoints={posedHandKeypoints}
                    enabledFingerMeta={enabledFingerMeta}
                    invScale={invScale}
                    handHitR={handHitR}
                  />

                  {/* Palm Center Handle */}
                  <PalmCenterHandle
                    selectedPoint={selectedPoint}
                    setSelectedPoint={setSelectedPoint}
                    placingStep={placingStep}
                    dragRef={dragRef}
                    palmCenter={palmCenter}
                    invScale={invScale}
                    handHitR={handHitR}
                    handThemeColor={handThemeColor}
                  />

                  {/* Wrist Handle */}
                  <WristHandle
                    selectedPoint={selectedPoint}
                    setSelectedPoint={setSelectedPoint}
                    placingStep={placingStep}
                    dragRef={dragRef}
                    arm={arm}
                    invScale={invScale}
                    handHitR={handHitR}
                    handThemeColor={handThemeColor}
                  />
                  </g>
                </svg>
              </div>
            </div>

            {/* Bottom Precision Nudge Bar */}
            <PrecisionNudgeBar
              selectedPoint={selectedPoint}
              nudgeStep={nudgeStep}
              setNudgeStep={setNudgeStep}
              moveHandPoint={moveHandPoint}
              selectedCoord={selectedCoord}
            />
          </div>

          {/* Right: Precision Hand Calibration Inspector */}
          <div className="vf-hand-inspector vf-scroll vf-safe-b min-h-0 flex-1 overflow-y-auto border-t border-slate-200 bg-white lg:col-span-5 lg:border-t-0 lg:border-l">
            <div className="divide-y divide-slate-200">
              {/* Section 1: State & Quick Calibration Actions */}
              <InspectorStateSection
                bodyRig={bodyRig}
                onChangeBodyRig={onChangeBodyRig}
                isAiRefining={isAiRefining}
                actionNotice={actionNotice}
                armKey={armKey}
                handVisKey={handVisKey}
                arm={arm}
                isLeft={isLeft}
                isViewerLeft={isViewerLeft}
                updateArm={updateArm}
                isHandVisible={isHandVisible}
                handleAiZoomRefineHand={handleAiZoomRefineHand}
                handleAutoFit21Pts={handleAutoFit21Pts}
                handleFlipThumbSide={handleFlipThumbSide}
                handleMirrorToOppositeHand={handleMirrorToOppositeHand}
                handleResetCurrentHand={handleResetCurrentHand}
              />

              {/* Section 2: Capsule Geometry & Root Coordinates */}
              <CapsuleGeometrySection
                selectedPoint={selectedPoint}
                setSelectedPoint={setSelectedPoint}
                rigidHandMove={rigidHandMove}
                wristSoloMove={wristSoloMove}
                setWristSoloMove={setWristSoloMove}
                arm={arm}
                palmCenter={palmCenter}
                handRadius={handRadius}
                forearmWidth={forearmWidth}
                sleeveLengthRatio={sleeveLengthRatio}
                updateArm={updateArm}
                moveHandPoint={moveHandPoint}
              />

              {/* Section 2.5: Finger Count & Digit Enable */}
              <FingerCountSection
                enabledFingersMap={enabledFingersMap}
                activeFingerCount={activeFingerCount}
                handleSetFingerCount={handleSetFingerCount}
                handleToggleDigit={handleToggleDigit}
              />

              {/* Section 3: Pose Presets & Finger Curls */}
              <section className="p-3.5 sm:p-4 space-y-3">
                <PoseCurlControls
                  arm={arm}
                  curls={curls}
                  enabledFingerMeta={enabledFingerMeta}
                  handleApplyPosePreset={handleApplyPosePreset}
                  handleFingerCurlChange={handleFingerCurlChange}
                />

                {/* Per-Joint 2D Planar FK Sliders (MCP θ1, PIP θ2, DIP θ3) */}
                <JointAngleSliders
                  jointAngleFilter={jointAngleFilter}
                  setJointAngleFilter={setJointAngleFilter}
                  fingerJointAngles={fingerJointAngles}
                  thumbSideSign={thumbSideSign}
                  enabledFingerMeta={enabledFingerMeta}
                  activeFingerCount={activeFingerCount}
                  handleJointAngleChange={handleJointAngleChange}
                  handleResetJointAngles={handleResetJointAngles}
                />
              </section>

              {/* Section 4: 21-Point Keypoint Table */}
              <KeypointTableSection
                selectedPoint={selectedPoint}
                setSelectedPoint={setSelectedPoint}
                fingerFilter={fingerFilter}
                setFingerFilter={setFingerFilter}
                enabledFingerMeta={enabledFingerMeta}
                getPointValue={getPointValue}
                moveHandPoint={moveHandPoint}
                handleStartPlaceFinger={handleStartPlaceFinger}
                keypointRows={keypointRows}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
