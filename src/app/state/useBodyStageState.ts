// useBodyStageState: body-rig, stage viewport and animation state
// Split from App.tsx (behaviour-preserving modularization). Statements moved
// verbatim in original relative order; former App locals arrive via the typed
// AppContext (ctx). Forward references to later logic modules read ctx.* at
// call time, matching the original closure over later declarations.

import { getCompatibleContourKeys, getContourMaxInsertable } from '../../core/anchorStorage';
import { type BodyRigState, type GestureIntent, type ExternalMotionDriveFrame, type RigAnimationClip, type EvaluatedRigAnimation } from '../../core/types';
import { buildDefaultBodyRigFromFace, buildCharacterDefaultAnimations } from '../../player/api/bodyRigEngine';
import { useRef, useState, useMemo } from 'react';
import type { AfterPerformanceLiveState } from './usePerformanceLiveState';

export function useBodyStageState(appCtx: AfterPerformanceLiveState) {
  const { initialSetup, hasPresetDefaultAnchor, landmarks, selectedAnchorKey, secondaryAnchorKey } = appCtx;

  // Direct DOM refs for 10Hz live telemetry/BPM/gesture readouts (zero React tree re-renders during live lip sync)
  const telemetryDbRef = useRef<HTMLSpanElement | null>(null);

  const telemetryHzRef = useRef<HTMLSpanElement | null>(null);

  const telemetryOpenPctRef = useRef<HTMLSpanElement | null>(null);

  const telemetryBarRef = useRef<HTMLDivElement | null>(null);

  const stageMicMeterBarRef = useRef<HTMLDivElement | null>(null);

  const stageMicDbRef = useRef<HTMLSpanElement | null>(null);

  const liveBpmTextRef = useRef<HTMLSpanElement | null>(null);

  const activeGestureLabelRef = useRef<HTMLParagraphElement | null>(null);

  const liveUiCacheRef = useRef({
    db: -999,
    hz: -999,
    pct: -999,
    micPct: -999,
    micDb: -999,
    bpm: -999,
    gestureText: '',
    pushedExpression: '',
  });

  // 2D Body & 21-Keypoint Hand Rig + IK + Semantic Gesture Library + External Drive
  const [bodyRig, setBodyRig] = useState<BodyRigState>(() =>
    buildDefaultBodyRigFromFace(
      hasPresetDefaultAnchor && initialSetup.defaultConfig
        ? initialSetup.defaultConfig.landmarks
        : initialSetup.preset.analysis.landmarks
    )
  );

  const [isDetectingBodyRig, setIsDetectingBodyRig] = useState(false);

  const [bodyRigNotice, setBodyRigNotice] = useState<string | null>(null);

  const [anchorEditTarget, setAnchorEditTarget] = useState<'face' | 'body'>('face');

  const anchorEditTargetRef = useRef(anchorEditTarget);

  const [hoveredBodyAnchorId, setHoveredBodyAnchorId] = useState<string | null>(null);

  const [showBodyMuscleOverlay, setShowBodyMuscleOverlay] = useState<boolean>(true);

  const showBodyMuscleOverlayRef = useRef(showBodyMuscleOverlay);

  const activeBodyJointIdRef = useRef<string | null>(null);

  const [bodyDragMode, setBodyDragMode] = useState<'setup' | 'ik' | 'preview'>('setup');

  const [headTurnDebug, setHeadTurnDebug] = useState({
    enabled: false,
    yaw: 0,
    pitch: 0,
    rollDeg: 0,
    autoSweep: false,
    hideOverlayOnSweep: false,
  });

  const headTurnDebugRef = useRef(headTurnDebug);

  const compatibleSecondaryKeys = useMemo(
    () => (selectedAnchorKey ? getCompatibleContourKeys(landmarks, selectedAnchorKey) : new Set<string>()),
    [landmarks, selectedAnchorKey]
  );

  const maxMultiInsertable = useMemo(
    () =>
      selectedAnchorKey && secondaryAnchorKey
        ? getContourMaxInsertable(landmarks, selectedAnchorKey, secondaryAnchorKey)
        : 0,
    [landmarks, selectedAnchorKey, secondaryAnchorKey]
  );

  const [showBodySkeleton, setShowBodySkeleton] = useState(false);

  const [showHandAnchorStudio, setShowHandAnchorStudio] = useState(false);

  const [showMotionStudio, setShowMotionStudio] = useState(false);

  const [handAnchorStudioSide, setHandAnchorStudioSide] = useState<'left' | 'right'>('right');

  const [manualGestureOverride, setManualGestureOverride] =
    useState<GestureIntent | null>(null);

  const [showExternalDrivePanel, setShowExternalDrivePanel] = useState(false);

  const [externalDriveFrame, setExternalDriveFrame] =
    useState<ExternalMotionDriveFrame | null>(null);

  const [externalDriveJson, setExternalDriveJson] = useState(() =>
    JSON.stringify(
      {
        intent: 'pointing',
        rightWrist: { x: 690, y: 520 },
        rightPose: 'pointing',
        rightHandInFront: true,
      },
      null,
      2
    )
  );

  const [externalDriveError, setExternalDriveError] = useState<string | null>(null);

  const [characterAnimations, setCharacterAnimations] = useState<RigAnimationClip[]>(() =>
    buildCharacterDefaultAnimations()
  );

  const [activeAnimationId, setActiveAnimationId] = useState<string | null>(null);

  const [animationLoopMode, setAnimationLoopMode] = useState<boolean>(true);

  const animationLoopModeRef = useRef<boolean>(animationLoopMode);

  const characterAnimationsRef = useRef<RigAnimationClip[]>(characterAnimations);

  const activeAnimationIdRef = useRef<string | null>(activeAnimationId);

  const animationStartTimeRef = useRef<number>(0);

  const evaluatedAnimationRef = useRef<EvaluatedRigAnimation | null>(null);

  // Refs for 60fps canvas & Web Audio pipeline
  const stageViewportRef = useRef<HTMLDivElement | null>(null);

  const stageInnerTransformRef = useRef<HTMLDivElement | null>(null);

  const zoomPctBadgeRef = useRef<HTMLSpanElement | null>(null);

  const marqueeBoxElRef = useRef<HTMLDivElement | null>(null);

  const marqueeRectRef = useRef<{
    left: number;
    top: number;
    width: number;
    height: number;
  } | null>(null);

  const isDraggingAnchorOverlayRef = useRef(false);

  const standbyDrawRafRef = useRef(0);

  const deferredBodySegTimerRef = useRef(0);

  const wheelCommitTimerRef = useRef(0);

  const anchorZoomRef = useRef(1);

  const anchorPanRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  const anchorTouchPtsRef = useRef<Map<number, { clientX: number; clientY: number }>>(new Map());

  const pinchStartRef = useRef<{
    dist: number;
    zoom: number;
    ox: number;
    oy: number;
  } | null>(null);

  const marqueeStartRef = useRef<{
    clientX: number;
    clientY: number;
    pointerId: number;
    rect: DOMRect;
  } | null>(null);

  const panDragStartRef = useRef<{
    clientX: number;
    clientY: number;
    panX: number;
    panY: number;
  } | null>(null);
  return { telemetryDbRef, telemetryHzRef, telemetryOpenPctRef, telemetryBarRef, stageMicMeterBarRef, stageMicDbRef, liveBpmTextRef, activeGestureLabelRef, liveUiCacheRef, bodyRig, setBodyRig, isDetectingBodyRig, setIsDetectingBodyRig, bodyRigNotice, setBodyRigNotice, anchorEditTarget, setAnchorEditTarget, anchorEditTargetRef, hoveredBodyAnchorId, setHoveredBodyAnchorId, showBodyMuscleOverlay, setShowBodyMuscleOverlay, showBodyMuscleOverlayRef, activeBodyJointIdRef, bodyDragMode, setBodyDragMode, headTurnDebug, setHeadTurnDebug, headTurnDebugRef, compatibleSecondaryKeys, maxMultiInsertable, showBodySkeleton, setShowBodySkeleton, showHandAnchorStudio, setShowHandAnchorStudio, showMotionStudio, setShowMotionStudio, handAnchorStudioSide, setHandAnchorStudioSide, manualGestureOverride, setManualGestureOverride, showExternalDrivePanel, setShowExternalDrivePanel, externalDriveFrame, setExternalDriveFrame, externalDriveJson, setExternalDriveJson, externalDriveError, setExternalDriveError, characterAnimations, setCharacterAnimations, activeAnimationId, setActiveAnimationId, animationLoopMode, setAnimationLoopMode, animationLoopModeRef, characterAnimationsRef, activeAnimationIdRef, animationStartTimeRef, evaluatedAnimationRef, stageViewportRef, stageInnerTransformRef, zoomPctBadgeRef, marqueeBoxElRef, marqueeRectRef, isDraggingAnchorOverlayRef, standbyDrawRafRef, deferredBodySegTimerRef, wheelCommitTimerRef, anchorZoomRef, anchorPanRef, anchorTouchPtsRef, pinchStartRef, marqueeStartRef, panDragStartRef };
}

export type AfterBodyStageState = AfterPerformanceLiveState & ReturnType<typeof useBodyStageState>;
