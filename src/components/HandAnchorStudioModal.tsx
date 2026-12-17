import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  Crosshair,
  Eye,
  EyeOff,
  FlipHorizontal2,
  Hand,
  Loader2,
  Maximize2,
  MousePointerClick,
  RotateCcw,
  Sparkles,
  Undo2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  applyHandJointAnglesToKeypoints,
  buildDefaultBodyRigFromFace,
  curlToFingerJointAngles,
  derivePoseHandKeypoints21,
  detectThumbSideSign,
  FINGER_GROUP_ORDER,
  getDefaultEnabledFingersForCount,
  getEnabledFingersMap,
  getFingerCurlsForPose,
  getFingerJointAnglesForPose,
  hasActiveHandJointAngles,
} from '../lib/bodyRigEngine';
import { computeSquareCoverCrop } from '../lib/lipSyncRenderer';
import type {
  ArmSkeletonState,
  BodyRigState,
  FaceLandmarks,
  FingerCurls,
  FingerGroup,
  FingerJointAnglesDeg,
  HandJointAnglesDeg,
  HandKeypoints21,
  HandPoseClass,
  Point2D,
} from '../types';

export interface HandAnchorStudioModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialSide?: 'left' | 'right';
  bodyRig: BodyRigState;
  landmarks: FaceLandmarks;
  sourceCanvas?: HTMLCanvasElement | null;
  portraitSrc: string;
  speciesOrLabel?: string;
  onChangeBodyRig: (next: BodyRigState) => void;
  fadeMode?: 'off' | 'subject' | 'anchors';
  fadeProtagonist?: boolean;
  protagonistOpacity?: number;
  anchorOpacity?: number;
  onSetFadeMode?: (mode: 'off' | 'subject' | 'anchors') => void;
  onToggleFadeProtagonist?: () => void;
  onChangeProtagonistOpacity?: (opacity: number) => void;
  onChangeAnchorOpacity?: (opacity: number) => void;
  modalBorderTransparency?: number;
}

type HandSide = 'left' | 'right';
type HandPointId = 'wrist' | 'palmCenter' | Exclude<keyof HandKeypoints21, 'wrist'>;
type DragTarget =
  | { kind: 'point'; id: HandPointId; pointerId: number; lastPt: Point2D }
  | { kind: 'radius'; pointerId: number }
  | {
      kind: 'pan';
      pointerId: number;
      startClientX: number;
      startClientY: number;
      startPanX: number;
      startPanY: number;
    };

const CANVAS_SIZE = 1000;

const FINGER_META: Array<{
  id: FingerGroup;
  label: string;
  zhLabel: string;
  color: string;
  keys: [
    Exclude<keyof HandKeypoints21, 'wrist'>,
    Exclude<keyof HandKeypoints21, 'wrist'>,
    Exclude<keyof HandKeypoints21, 'wrist'>,
    Exclude<keyof HandKeypoints21, 'wrist'>,
  ];
}> = [
  {
    id: 'thumb',
    label: 'Thumb',
    zhLabel: '拇指',
    color: '#f59e0b',
    keys: ['thumbMcp', 'thumbPip', 'thumbDip', 'thumbTip'],
  },
  {
    id: 'index',
    label: 'Index',
    zhLabel: '食指',
    color: '#22d3ee',
    keys: ['indexMcp', 'indexPip', 'indexDip', 'indexTip'],
  },
  {
    id: 'middle',
    label: 'Middle',
    zhLabel: '中指',
    color: '#34d399',
    keys: ['middleMcp', 'middlePip', 'middleDip', 'middleTip'],
  },
  {
    id: 'ring',
    label: 'Ring',
    zhLabel: '无名指',
    color: '#a78bfa',
    keys: ['ringMcp', 'ringPip', 'ringDip', 'ringTip'],
  },
  {
    id: 'pinky',
    label: 'Pinky',
    zhLabel: '小指',
    color: '#f472b6',
    keys: ['pinkyMcp', 'pinkyPip', 'pinkyDip', 'pinkyTip'],
  },
];

const POSE_OPTIONS: Array<{ id: HandPoseClass; label: string; zh: string }> = [
  { id: 'neutral', label: 'Neutral', zh: '自然' },
  { id: 'open-palm', label: 'Open Palm', zh: '张开' },
  { id: 'fist', label: 'Fist', zh: '握拳' },
  { id: 'victory', label: 'Victory (V)', zh: 'V手势' },
  { id: 'thumbs-up', label: 'Thumbs Up', zh: '点赞' },
  { id: 'ok', label: 'OK Sign', zh: 'OK手势' },
  { id: 'rock', label: 'Rock / Horns', zh: '摇滚礼' },
  { id: 'gun', label: 'Finger Gun', zh: '手枪' },
  { id: 'spread', label: 'Spread Wide', zh: '大张开' },
  { id: 'pointing', label: 'Pointing', zh: '指点' },
  { id: 'counting', label: 'Counting', zh: '计数' },
  { id: 'palm-up', label: 'Palm Up', zh: '托掌' },
  { id: 'waving', label: 'Waving', zh: '挥手' },
  { id: 'chin-touch', label: 'Chin Touch', zh: '托腮' },
  { id: 'pinch', label: 'Pinch', zh: '捏合' },
];

const VALID_POSES = new Set<HandPoseClass>(POSE_OPTIONS.map((p) => p.id));

const JOINT_LABELS: Record<HandPointId, string> = {
  wrist: 'Wrist · 手腕',
  palmCenter: 'Palm Center · 掌心',
  thumbMcp: 'Thumb MCP · 拇指根',
  thumbPip: 'Thumb IP/PIP · 拇指中节',
  thumbDip: 'Thumb DIP · 拇指末节',
  thumbTip: 'Thumb Tip · 拇指尖',
  indexMcp: 'Index MCP · 食指根',
  indexPip: 'Index PIP · 食指中节',
  indexDip: 'Index DIP · 食指末节',
  indexTip: 'Index Tip · 食指尖',
  middleMcp: 'Middle MCP · 中指根',
  middlePip: 'Middle PIP · 中指中节',
  middleDip: 'Middle DIP · 中指末节',
  middleTip: 'Middle Tip · 中指尖',
  ringMcp: 'Ring MCP · 无名指根',
  ringPip: 'Ring PIP · 无名指中节',
  ringDip: 'Ring DIP · 无名指末节',
  ringTip: 'Ring Tip · 无名指尖',
  pinkyMcp: 'Pinky MCP · 小指根',
  pinkyPip: 'Pinky PIP · 小指中节',
  pinkyDip: 'Pinky DIP · 小指末节',
  pinkyTip: 'Pinky Tip · 小指尖',
};

function clampCoord(v: number): number {
  return Math.max(0, Math.min(1000, Math.round(v)));
}

function clampRange(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function resolvePalmCenter(arm: ArmSkeletonState): Point2D {
  if (arm.palmCenter) return arm.palmCenter;
  const fDx = arm.wrist.x - arm.elbow.x;
  const fDy = arm.wrist.y - arm.elbow.y;
  const fLen = Math.max(12, Math.hypot(fDx, fDy));
  const handR = arm.handRadius ?? 30;
  return {
    x: clampCoord(arm.wrist.x + (fDx / fLen) * handR * 0.72),
    y: clampCoord(arm.wrist.y + (fDy / fLen) * handR * 0.72),
  };
}

function resolveArmHandKeypoints(arm: ArmSkeletonState, isLeft: boolean): HandKeypoints21 {
  if (arm.handKeypoints) {
    return {
      ...arm.handKeypoints,
      wrist: { ...arm.wrist },
    };
  }
  const palm = resolvePalmCenter(arm);
  return derivePoseHandKeypoints21(
    arm.wrist,
    arm.elbow,
    isLeft,
    arm.poseClass,
    arm.fingerCurls,
    arm.handRadius ?? 30,
    palm
  );
}

function getAllKeypointIds(
  fingerFilter: 'all' | FingerGroup,
  enabledMap?: Record<FingerGroup, boolean>
): HandPointId[] {
  if (fingerFilter === 'all') {
    const activeMetas = enabledMap ? FINGER_META.filter((f) => enabledMap[f.id]) : FINGER_META;
    return ['wrist', 'palmCenter', ...activeMetas.flatMap((f) => f.keys)];
  }
  const meta = FINGER_META.find((f) => f.id === fingerFilter);
  return meta ? [...meta.keys] : ['wrist', 'palmCenter'];
}

const VF_STUDIO_CSS = `/* Mobile-first studio touch layer (duplicated in OralDebugStudio by design:
   the two surfaces share no stylesheet in this file set). Desktop keeps the
   compact density; coarse pointers / small screens get 44px targets,
   finger-sized slider thumbs, 16px inputs (no iOS focus zoom), visible
   focus rings, thin scrollbars and safe-area padding. */
.vf-studio{-webkit-tap-highlight-color:transparent}
.vf-studio button{touch-action:manipulation}
.vf-studio button:focus-visible,.vf-studio select:focus-visible,.vf-studio input:focus-visible,.vf-studio [tabindex]:focus-visible{outline:2px solid #2563eb;outline-offset:2px}
.vf-studio .vf-scroll{overscroll-behavior:contain;-webkit-overflow-scrolling:touch;scrollbar-width:thin;scrollbar-color:rgba(100,116,139,.55) transparent}
.vf-studio .vf-scroll::-webkit-scrollbar{width:6px;height:6px}
.vf-studio .vf-scroll::-webkit-scrollbar-thumb{background:rgba(100,116,139,.55);border-radius:999px}
@media (max-width:1023px){
.vf-studio .vf-safe-t{padding-top:max(.625rem,env(safe-area-inset-top))}
.vf-studio .vf-safe-b{padding-bottom:max(.75rem,env(safe-area-inset-bottom))}
.vf-studio .vf-safe-x{padding-left:max(.875rem,env(safe-area-inset-left));padding-right:max(.875rem,env(safe-area-inset-right))}
.vf-studio .vf-chiprow{-webkit-mask-image:linear-gradient(to right,#000 calc(100% - 30px),transparent);mask-image:linear-gradient(to right,#000 calc(100% - 30px),transparent)}
}
@media (max-width:767px),(pointer:coarse){
.vf-studio button,.vf-studio select{min-height:44px;min-width:44px}
.vf-studio input[type=number],.vf-studio input[type=text]{min-height:44px;font-size:16px}
.vf-studio select{font-size:16px}
.vf-studio input[type=color]{min-height:44px;min-width:44px}
.vf-studio input[type=range]{height:44px;touch-action:pan-y;-webkit-appearance:none;appearance:none;background:transparent}
.vf-studio input[type=range]::-webkit-slider-runnable-track{height:6px;border-radius:999px;background:rgba(100,116,139,.4)}
.vf-studio input[type=range]::-webkit-slider-thumb{-webkit-appearance:none;width:28px;height:28px;margin-top:-11px;border-radius:50%;background:#fff;border:2px solid #2563eb;box-shadow:0 1px 4px rgba(15,23,42,.35)}
.vf-studio input[type=range]::-moz-range-track{height:6px;border-radius:999px;background:rgba(100,116,139,.4)}
.vf-studio input[type=range]::-moz-range-thumb{width:26px;height:26px;border-radius:50%;background:#fff;border:2px solid #2563eb;box-shadow:0 1px 4px rgba(15,23,42,.35)}
}
@media (orientation:landscape) and (max-height:540px) and (max-width:1023px){
.vf-hand-workspace{display:grid!important;grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);overflow:hidden}
.vf-hand-left{min-height:0}
.vf-hand-stage{height:auto!important;min-height:0!important;flex:1}
.vf-hand-inspector{overflow-y:auto;min-height:0;border-top:0;border-left:1px solid #e2e8f0}
}
`;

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
  const [localFadeMode, setLocalFadeMode] = useState<'off' | 'subject' | 'anchors'>('off');
  const [localProtagonistOpacity, setLocalProtagonistOpacity] = useState<number>(0.35);
  const [localAnchorOpacity, setLocalAnchorOpacity] = useState<number>(0.25);

  const currentFadeMode: 'off' | 'subject' | 'anchors' =
    fadeModeProp !== undefined
      ? fadeModeProp
      : fadeProtagonistProp !== undefined
        ? fadeProtagonistProp
          ? 'subject'
          : 'off'
        : localFadeMode;
  const isFadedSubject = currentFadeMode === 'subject';
  const isFadedAnchors = currentFadeMode === 'anchors';
  const currentOpacity =
    protagonistOpacityProp !== undefined ? protagonistOpacityProp : localProtagonistOpacity;
  const currentAnchorOpacity =
    anchorOpacityProp !== undefined ? anchorOpacityProp : localAnchorOpacity;

  const setMode = (next: 'off' | 'subject' | 'anchors') => {
    if (onSetFadeMode) {
      onSetFadeMode(next);
    } else if (onToggleFadeProtagonist) {
      if ((next === 'subject') !== Boolean(fadeProtagonistProp)) {
        onToggleFadeProtagonist();
      }
    } else {
      setLocalFadeMode(next);
    }
  };

  const handleCycleFade = () => {
    const next =
      currentFadeMode === 'off'
        ? 'subject'
        : currentFadeMode === 'subject'
          ? 'anchors'
          : 'off';
    setMode(next);
  };

  const handleOpacityChange = (val: number) => {
    if (onChangeProtagonistOpacity) {
      onChangeProtagonistOpacity(val);
    } else {
      setLocalProtagonistOpacity(val);
    }
  };

  const handleAnchorOpacityChange = (val: number) => {
    if (onChangeAnchorOpacity) {
      onChangeAnchorOpacity(val);
    } else {
      setLocalAnchorOpacity(val);
    }
  };

  const [selectedPoint, setSelectedPoint] = useState<HandPointId>('palmCenter');
  const [fingerFilter, setFingerFilter] = useState<'all' | FingerGroup>('all');
  const [jointAngleFilter, setJointAngleFilter] = useState<'all' | FingerGroup>('all');
  const [rigidHandMove, setRigidHandMove] = useState<boolean>(true);
  const [wristSoloMove, setWristSoloMove] = useState<boolean>(true);
  const [chainFollow, setChainFollow] = useState<boolean>(true);
  const [showCapsulePreview, setShowCapsulePreview] = useState<boolean>(true);
  const [showJointLabels, setShowJointLabels] = useState<boolean>(false);
  const [nudgeStep, setNudgeStep] = useState<1 | 5>(1);
  const [zoom, setZoom] = useState<number>(3.2);
  const [pan, setPan] = useState<Point2D>({ x: 0, y: 0 });
  const [squareSizePx, setSquareSizePx] = useState<number>(480);
  const [placingStep, setPlacingStep] = useState<
    'idle' | 'wrist' | 'tip' | 'fingerMcp' | 'fingerTip' | 'pinkyMcp' | 'pinkyTip'
  >('idle');
  const [placingFinger, setPlacingFinger] = useState<FingerGroup>('pinky');
  const [placingWristPt, setPlacingWristPt] = useState<Point2D | null>(null);
  const [isAiRefining, setIsAiRefining] = useState<boolean>(false);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  const activePlacingFingerId: FingerGroup =
    placingStep === 'pinkyMcp' || placingStep === 'pinkyTip' ? 'pinky' : placingFinger;
  const currentPlacingFingerMeta =
    FINGER_META.find((f) => f.id === activePlacingFingerId) || FINGER_META[4];
  const isPlacingFinger =
    placingStep === 'fingerMcp' ||
    placingStep === 'fingerTip' ||
    placingStep === 'pinkyMcp' ||
    placingStep === 'pinkyTip';

  const initialSnapshotRef = useRef<BodyRigState | null>(null);
  const nativeImgRef = useRef<HTMLImageElement | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageContainerRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const dragRef = useRef<DragTarget | null>(null);

  const armKey: 'leftArm' | 'rightArm' = side === 'left' ? 'leftArm' : 'rightArm';
  const handVisKey: 'leftHand' | 'rightHand' = side === 'left' ? 'leftHand' : 'rightHand';
  const arm = bodyRig.anchors[armKey];
  const isLeft = side === 'left';
  const isViewerLeft = arm.wrist.x <= bodyRig.anchors.chestCenter.x;
  const handKeypoints = useMemo(() => resolveArmHandKeypoints(arm, isLeft), [arm, isLeft]);
  const palmCenter = useMemo(() => resolvePalmCenter(arm), [arm]);
  const curls = useMemo(
    () => arm.fingerCurls ?? getFingerCurlsForPose(arm.poseClass),
    [arm.fingerCurls, arm.poseClass]
  );
  const fingerJointAngles = useMemo<HandJointAnglesDeg>(
    () => arm.fingerJointAngles ?? getFingerJointAnglesForPose(arm.poseClass),
    [arm.fingerJointAngles, arm.poseClass]
  );
  const hasPoseOffset = useMemo(
    () => hasActiveHandJointAngles(fingerJointAngles),
    [fingerJointAngles]
  );
  const thumbSideSign = useMemo(
    () => detectThumbSideSign(arm.wrist, handKeypoints, isViewerLeft, palmCenter),
    [arm.wrist, handKeypoints, isViewerLeft, palmCenter]
  );
  const posedHandKeypoints = useMemo(
    () =>
      hasPoseOffset
        ? applyHandJointAnglesToKeypoints(
            handKeypoints,
            arm.wrist,
            0,
            fingerJointAngles,
            thumbSideSign
          )
        : handKeypoints,
    [hasPoseOffset, handKeypoints, arm.wrist, fingerJointAngles, thumbSideSign]
  );
  const handRadius = clampRange(arm.handRadius ?? 30, 14, 135);
  const forearmWidth = clampRange(arm.forearmWidth ?? 30, 14, 85);
  const sleeveLengthRatio = clampRange(arm.sleeveLengthRatio ?? 0.55, 0, 1);
  const enabledFingersMap = useMemo(() => getEnabledFingersMap(arm), [arm]);
  const enabledFingerMeta = useMemo(
    () => FINGER_META.filter((f) => enabledFingersMap[f.id]),
    [enabledFingersMap]
  );
  const activeFingerCount = enabledFingerMeta.length;

  const leftViewerHint =
    bodyRig.anchors.leftArm.wrist.x <= bodyRig.anchors.chestCenter.x ? '画面左' : '画面右';
  const rightViewerHint =
    bodyRig.anchors.rightArm.wrist.x <= bodyRig.anchors.chestCenter.x ? '画面左' : '画面右';

  const latestRef = useRef({
    bodyRig,
    side,
    armKey,
    arm,
    handKeypoints,
    palmCenter,
    rigidHandMove,
    wristSoloMove,
    chainFollow,
    onChangeBodyRig,
  });
  latestRef.current = {
    bodyRig,
    side,
    armKey,
    arm,
    handKeypoints,
    palmCenter,
    rigidHandMove,
    wristSoloMove,
    chainFollow,
    onChangeBodyRig,
  };

  // Enforce exact 1:1 square container pixels regardless of modal viewport aspect ratio
  useEffect(() => {
    if (!isOpen) return;
    const el = stageContainerRef.current;
    if (!el) return;
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      const s = Math.max(180, Math.floor(Math.min(rect.width - 24, rect.height - 24)));
      setSquareSizePx(s);
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, [isOpen]);

  // Focus viewport on a specific hand side (including slight forearm approach so wrist stays clear of frame edge)
  const focusOnHand = useCallback((targetRig: BodyRigState, targetSide: HandSide) => {
    const tArm = targetRig.anchors[targetSide === 'left' ? 'leftArm' : 'rightArm'];
    const tHk = resolveArmHandKeypoints(tArm, targetSide === 'left');
    const tPalm = resolvePalmCenter(tArm);
    const foreApproach: Point2D = {
      x: clampCoord(tArm.wrist.x + (tArm.elbow.x - tArm.wrist.x) * 0.28),
      y: clampCoord(tArm.wrist.y + (tArm.elbow.y - tArm.wrist.y) * 0.28),
    };
    const tEnabled = getEnabledFingersMap(tArm);
    const pts: Point2D[] = [tArm.wrist, foreApproach, tPalm];
    for (const fMeta of FINGER_META) {
      if (tEnabled[fMeta.id]) {
        pts.push(tHk[fMeta.keys[3]]);
      }
    }
    let minX = 1000;
    let maxX = 0;
    let minY = 1000;
    let maxY = 0;
    for (const p of pts) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
    const cx = (minX + maxX) * 0.5;
    const cy = (minY + maxY) * 0.5;
    const span = Math.max(95, maxX - minX, maxY - minY);
    const targetZoom = clampRange(Math.round((440 / span) * 10) / 10, 2.0, 5.0);
    setZoom(targetZoom);
    const pctPerPx = targetZoom / 10;
    setPan({
      x: clampRange((500 - cx) * pctPerPx, -480, 480),
      y: clampRange((500 - cy) * pctPerPx, -480, 480),
    });
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    initialSnapshotRef.current = JSON.parse(JSON.stringify(bodyRig)) as BodyRigState;
    setSide(initialSide);
    setSelectedPoint('palmCenter');
    setPlacingStep('idle');
    setPlacingWristPt(null);
    setActionNotice(null);
    focusOnHand(bodyRig, initialSide);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, initialSide]);

  // Draw sourceCanvas immediately, then upgrade to crisp native-resolution portraitSrc when loaded
  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    nativeImgRef.current = null;
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (sourceCanvas) {
      ctx.clearRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);
      ctx.drawImage(sourceCanvas, 0, 0, CANVAS_SIZE, CANVAS_SIZE);
    }

    if (portraitSrc) {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        if (cancelled || img.naturalWidth <= 0 || img.naturalHeight <= 0) return;
        nativeImgRef.current = img;
        const c = previewCanvasRef.current;
        const cctx = c?.getContext('2d');
        if (!cctx) return;
        cctx.clearRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);
        cctx.imageSmoothingEnabled = true;
        cctx.imageSmoothingQuality = 'high';
        const { sx, sy, sw, sh } = computeSquareCoverCrop(
          img.naturalWidth,
          img.naturalHeight
        );
        cctx.drawImage(img, sx, sy, sw, sh, 0, 0, CANVAS_SIZE, CANVAS_SIZE);
      };
      img.src = portraitSrc;
    }

    return () => {
      cancelled = true;
    };
  }, [isOpen, sourceCanvas, portraitSrc]);

  const updateArm = useCallback(
    (mutator: (prevArm: ArmSkeletonState, rig: BodyRigState) => ArmSkeletonState) => {
      const { bodyRig: curRig, armKey: curArmKey, side: curSide, onChangeBodyRig: emit } =
        latestRef.current;
      const nextArm = mutator(curRig.anchors[curArmKey], curRig);
      // Clear stale IK target on the edited side so stage immediately reflects rest hand calibration
      let nextIkTargets = curRig.ikTargets ? { ...curRig.ikTargets } : undefined;
      if (nextIkTargets) {
        if (curSide === 'left') delete nextIkTargets.leftWrist;
        else delete nextIkTargets.rightWrist;
        if (!nextIkTargets.leftWrist && !nextIkTargets.rightWrist) {
          nextIkTargets = undefined;
        }
      }
      emit({
        ...curRig,
        source: 'manual',
        detected: true,
        hasVisibleArms: true,
        ikTargets: nextIkTargets,
        anchors: {
          ...curRig.anchors,
          [curArmKey]: nextArm,
        },
      });
    },
    []
  );

  const getPointValue = useCallback(
    (id: HandPointId, srcArm = arm, srcHk = handKeypoints, srcPalm = palmCenter): Point2D => {
      if (id === 'wrist') return srcArm.wrist;
      if (id === 'palmCenter') return srcPalm;
      return srcHk[id];
    },
    [arm, handKeypoints, palmCenter]
  );

  const moveHandPoint = useCallback(
    (id: HandPointId, nextPt: Point2D, opts?: { deltaOnly?: boolean }) => {
      const clamped: Point2D = { x: clampCoord(nextPt.x), y: clampCoord(nextPt.y) };
      updateArm((prevArm) => {
        const curIsLeft = latestRef.current.side === 'left';
        const prevHk = resolveArmHandKeypoints(prevArm, curIsLeft);
        const prevPalm = resolvePalmCenter(prevArm);
        const prevPt =
          id === 'wrist' ? prevArm.wrist : id === 'palmCenter' ? prevPalm : prevHk[id];
        const dx = clamped.x - prevPt.x;
        const dy = clamped.y - prevPt.y;

        if (id === 'wrist' || id === 'palmCenter') {
          const allowRigidShift =
            id === 'wrist'
              ? !latestRef.current.wristSoloMove && latestRef.current.rigidHandMove && !opts?.deltaOnly
              : latestRef.current.rigidHandMove && !opts?.deltaOnly;
          if (allowRigidShift) {
            const shiftedHk: HandKeypoints21 = { ...prevHk };
            (Object.keys(shiftedHk) as Array<keyof HandKeypoints21>).forEach((k) => {
              shiftedHk[k] = {
                x: clampCoord(shiftedHk[k].x + dx),
                y: clampCoord(shiftedHk[k].y + dy),
              };
            });
            const nextWrist =
              id === 'wrist'
                ? clamped
                : { x: clampCoord(prevArm.wrist.x + dx), y: clampCoord(prevArm.wrist.y + dy) };
            const nextPalm =
              id === 'palmCenter'
                ? clamped
                : { x: clampCoord(prevPalm.x + dx), y: clampCoord(prevPalm.y + dy) };
            shiftedHk.wrist = { ...nextWrist };
            return {
              ...prevArm,
              wrist: nextWrist,
              palmCenter: nextPalm,
              handKeypoints: shiftedHk,
            };
          }
          if (id === 'wrist') {
            return {
              ...prevArm,
              wrist: clamped,
              handKeypoints: {
                ...prevHk,
                wrist: clamped,
              },
            };
          }
          return {
            ...prevArm,
            palmCenter: clamped,
          };
        }

        const nextHk: HandKeypoints21 = { ...prevHk, [id]: clamped };
        if (latestRef.current.chainFollow && !opts?.deltaOnly) {
          for (const fMeta of FINGER_META) {
            const idx = fMeta.keys.indexOf(id);
            if (idx >= 0 && idx < fMeta.keys.length - 1) {
              const parentPt = idx === 0 ? prevArm.wrist : prevHk[fMeta.keys[idx - 1]];
              const vOldX = prevPt.x - parentPt.x;
              const vOldY = prevPt.y - parentPt.y;
              const vNewX = clamped.x - parentPt.x;
              const vNewY = clamped.y - parentPt.y;
              const oldLen = Math.hypot(vOldX, vOldY);
              const newLen = Math.hypot(vNewX, vNewY);
              const dAngle =
                oldLen > 2 && newLen > 2
                  ? Math.atan2(vNewY, vNewX) - Math.atan2(vOldY, vOldX)
                  : 0;
              const cosA = Math.cos(dAngle);
              const sinA = Math.sin(dAngle);
              const hasRot = Math.abs(dAngle) > 0.001;

              for (let j = idx + 1; j < fMeta.keys.length; j++) {
                const childKey = fMeta.keys[j];
                const oldChild = prevHk[childKey];
                if (hasRot) {
                  const relX = oldChild.x - prevPt.x;
                  const relY = oldChild.y - prevPt.y;
                  const rotX = relX * cosA - relY * sinA;
                  const rotY = relX * sinA + relY * cosA;
                  nextHk[childKey] = {
                    x: clampCoord(clamped.x + rotX),
                    y: clampCoord(clamped.y + rotY),
                  };
                } else {
                  nextHk[childKey] = {
                    x: clampCoord(oldChild.x + dx),
                    y: clampCoord(oldChild.y + dy),
                  };
                }
              }
              break;
            }
          }
        }
        return {
          ...prevArm,
          handKeypoints: nextHk,
        };
      });
    },
    [updateArm]
  );

  // Keyboard arrow nudge & Esc handling
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')
      ) {
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        if (placingStep !== 'idle') {
          setPlacingStep('idle');
          setPlacingWristPt(null);
        } else {
          onClose();
        }
        return;
      }
      if (e.key === 'h' || e.key === 'H') {
        const target = e.target as HTMLElement | null;
        if (
          target &&
          (target.tagName === 'INPUT' ||
            target.tagName === 'TEXTAREA' ||
            target.isContentEditable)
        ) {
          return;
        }
        e.preventDefault();
        handleCycleFade();
        return;
      }
      const step = e.shiftKey ? 5 : nudgeStep;
      let dx = 0;
      let dy = 0;
      if (e.key === 'ArrowLeft') dx = -step;
      else if (e.key === 'ArrowRight') dx = step;
      else if (e.key === 'ArrowUp') dy = -step;
      else if (e.key === 'ArrowDown') dy = step;
      else return;

      e.preventDefault();
      const curPt = getPointValue(selectedPoint);
      moveHandPoint(selectedPoint, { x: curPt.x + dx, y: curPt.y + dy });
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    isOpen,
    nudgeStep,
    selectedPoint,
    getPointValue,
    moveHandPoint,
    onClose,
    placingStep,
    handleCycleFade,
  ]);

  const clientToCanvasPt = (clientX: number, clientY: number): Point2D | null => {
    const svg = svgRef.current;
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const rawX = ((clientX - rect.left) / rect.width) * CANVAS_SIZE;
    const rawY = ((clientY - rect.top) / rect.height) * CANVAS_SIZE;
    if (!Number.isFinite(rawX) || !Number.isFinite(rawY)) return null;
    return { x: clampCoord(rawX), y: clampCoord(rawY) };
  };

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag || e.pointerId !== drag.pointerId) return;

      if (drag.kind === 'pan') {
        const denom = Math.max(220, squareSizePx);
        const dxPct = ((e.clientX - drag.startClientX) / denom) * 100;
        const dyPct = ((e.clientY - drag.startClientY) / denom) * 100;
        setPan({
          x: clampRange(drag.startPanX + dxPct, -480, 480),
          y: clampRange(drag.startPanY + dyPct, -480, 480),
        });
        return;
      }

      const pt = clientToCanvasPt(e.clientX, e.clientY);
      if (!pt) return;

      if (drag.kind === 'radius') {
        const curPalm = latestRef.current.palmCenter;
        const nextR = clampRange(
          Math.round(Math.hypot(pt.x - curPalm.x, pt.y - curPalm.y)),
          14,
          135
        );
        updateArm((prevArm) => ({
          ...prevArm,
          handRadius: nextR,
        }));
        return;
      }

      if (drag.kind === 'point') {
        if (pt.x === drag.lastPt.x && pt.y === drag.lastPt.y) return;
        drag.lastPt = pt;
        moveHandPoint(drag.id, pt);
      }
    };

    const onUp = (e: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag || e.pointerId !== drag.pointerId) return;
      dragRef.current = null;
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [moveHandPoint, updateArm]);

  if (!isOpen) return null;

  const isHandVisible = bodyRig.partVisibility[handVisKey] && arm.visible;

  // Exact hand capsule envelope preview (matching bodyRigEngine.ts buildSingleArmCache)
  const wpDx = palmCenter.x - arm.wrist.x;
  const wpDy = palmCenter.y - arm.wrist.y;
  const wpLen = Math.hypot(wpDx, wpDy);
  const axisRefDx = wpLen >= 4 ? wpDx : arm.wrist.x - arm.elbow.x;
  const axisRefDy = wpLen >= 4 ? wpDy : arm.wrist.y - arm.elbow.y;
  const axisRefLen = Math.max(1, Math.hypot(axisRefDx, axisRefDy));
  const axisUx = axisRefDx / axisRefLen;
  const axisUy = axisRefDy / axisRefLen;
  let tipSpan =
    wpLen >= 4
      ? Math.max(wpLen * 1.38, Math.min(handRadius * 1.25, wpLen + handRadius * 0.48))
      : handRadius * 1.25;
  const tipPts = enabledFingerMeta.map((f) => handKeypoints[f.keys[3]]);
  let maxHkSpan = 0;
  for (const tp of tipPts) {
    const proj = (tp.x - arm.wrist.x) * axisUx + (tp.y - arm.wrist.y) * axisUy;
    if (proj > maxHkSpan) maxHkSpan = proj;
  }
  if (maxHkSpan > 4) {
    tipSpan = clampRange(maxHkSpan, Math.max(wpLen * 1.15, handRadius * 0.85), Math.max(handRadius * 1.65, maxHkSpan));
  }
  const tipPx: Point2D = {
    x: arm.wrist.x + axisUx * tipSpan,
    y: arm.wrist.y + axisUy * tipSpan,
  };
  const handAxisAngleDeg = (Math.atan2(axisUy, axisUx) * 180) / Math.PI;
  const capsuleCenter: Point2D = {
    x: (arm.wrist.x + tipPx.x) * 0.5,
    y: (arm.wrist.y + tipPx.y) * 0.5,
  };
  const capsuleHalfLen = tipSpan * 0.5 + handRadius * 0.52;

  const invScale = 1 / Math.max(1, Math.pow(zoom, 0.72));
  // >=44px-equivalent invisible hit radius (stage units) for hand points.
  const handHitR = (baseUnits: number) =>
    Math.max(
      baseUnits * invScale,
      Math.min(56, 22000 / Math.max(220, squareSizePx * Math.max(zoom, 0.5)), baseUnits * 2.6)
    );
  const selectedCoord = getPointValue(selectedPoint);
  const handThemeColor = isLeft ? '#22d3ee' : '#fb923c';

  const handleStartPlaceFinger = (targetFinger: FingerGroup) => {
    if (isPlacingFinger && activePlacingFingerId === targetFinger) {
      setPlacingStep('idle');
      setPlacingWristPt(null);
      setActionNotice(null);
      return;
    }
    const fMeta = FINGER_META.find((f) => f.id === targetFinger) || FINGER_META[4];
    setPlacingFinger(targetFinger);
    setPlacingWristPt(null);
    setPlacingStep('fingerMcp');
    setFingerFilter(targetFinger);
    setZoom((z) => Math.max(z, 2.8));
    setActionNotice(`1/2 请点击${fMeta.zhLabel}根部关节 (${fMeta.label} MCP · Esc 取消)`);
  };

  const handleStageClickForPlace = (e: React.PointerEvent<SVGSVGElement>) => {
    if (placingStep === 'idle') return;
    e.preventDefault();
    e.stopPropagation();
    const pt = clientToCanvasPt(e.clientX, e.clientY);
    if (!pt) return;

    if (placingStep === 'wrist') {
      setPlacingWristPt(pt);
      setPlacingStep('tip');
      setActionNotice('1/2 已设定手腕位置，请继续点击中指指尖（或手掌最前端）');
      return;
    }

    if (placingStep === 'tip' && placingWristPt) {
      const wristPt = placingWristPt;
      const tipPt = pt;
      const span = Math.max(20, Math.hypot(tipPt.x - wristPt.x, tipPt.y - wristPt.y));
      const nextRadius = clampRange(Math.round(span * 0.44), 14, 135);
      const nextPalm: Point2D = {
        x: clampCoord(wristPt.x + (tipPt.x - wristPt.x) * 0.42),
        y: clampCoord(wristPt.y + (tipPt.y - wristPt.y) * 0.42),
      };
      const neutralCurls = getFingerCurlsForPose('neutral');
      const neutralAngles = getFingerJointAnglesForPose('neutral');
      const nextHk = derivePoseHandKeypoints21(
        wristPt,
        arm.elbow,
        isViewerLeft,
        'neutral',
        neutralCurls,
        nextRadius,
        nextPalm
      );
      updateArm((prevArm) => ({
        ...prevArm,
        visible: true,
        confidence: 0.95,
        wrist: wristPt,
        palmCenter: nextPalm,
        handRadius: nextRadius,
        poseClass: 'neutral',
        fingerCurls: neutralCurls,
        fingerJointAngles: neutralAngles,
        handKeypoints: nextHk,
      }));
      setPlacingStep('idle');
      setPlacingWristPt(null);
      setSelectedPoint('palmCenter');
      setActionNotice('已完成两点快速定手，可继续微调各指节或点击 AI 局部精识别');
      return;
    }

    if (placingStep === 'fingerMcp' || placingStep === 'pinkyMcp') {
      const activeF = placingStep === 'pinkyMcp' ? 'pinky' : placingFinger;
      const fMeta = FINGER_META.find((f) => f.id === activeF) || FINGER_META[4];
      setPlacingWristPt(pt);
      setPlacingStep(placingStep === 'pinkyMcp' ? 'pinkyTip' : 'fingerTip');
      setActionNotice(`1/2 已设定${fMeta.zhLabel}根部 (MCP)，请继续点击${fMeta.zhLabel}指尖 (Tip)`);
      return;
    }

    if ((placingStep === 'fingerTip' || placingStep === 'pinkyTip') && placingWristPt) {
      const activeF = placingStep === 'pinkyTip' ? 'pinky' : placingFinger;
      const fMeta = FINGER_META.find((f) => f.id === activeF) || FINGER_META[4];
      const mcpPt = placingWristPt;
      const tipPt = pt;
      const pDx = tipPt.x - mcpPt.x;
      const pDy = tipPt.y - mcpPt.y;
      const pLen = Math.max(4, Math.hypot(pDx, pDy));
      const pUx = pDx / pLen;
      const pUy = pDy / pLen;

      // Finger phalanx proportional segmentation
      let pipRatio = 0.42;
      let dipRatio = 0.74;
      if (activeF === 'thumb') {
        pipRatio = 0.38;
        dipRatio = 0.68;
      }

      // Normal perpendicular vector relative to palm center
      const toPalmX = palmCenter.x - mcpPt.x;
      const toPalmY = palmCenter.y - mcpPt.y;
      let perpX = -pUy;
      let perpY = pUx;
      const dotPalm = perpX * toPalmX + perpY * toPalmY;

      // Natural ergonomic knuckle curvature:
      // Thumb curves naturally towards palm center
      // Pinky curves subtly outward toward ulnar border
      // Index, Middle, Ring maintain natural finger posture
      let bow = Math.min(3, pLen * 0.04);
      if (activeF === 'thumb') {
        if (dotPalm < 0) {
          perpX = -perpX;
          perpY = -perpY;
        }
        bow = Math.min(4.5, pLen * 0.06);
      } else if (activeF === 'pinky') {
        if (dotPalm > 0) {
          perpX = -perpX;
          perpY = -perpY;
        }
        bow = Math.min(3.5, pLen * 0.05);
      } else {
        bow = Math.min(2.5, pLen * 0.03);
        if (dotPalm < 0) {
          perpX = -perpX;
          perpY = -perpY;
        }
      }

      const pipPt: Point2D = {
        x: clampCoord(mcpPt.x + pDx * pipRatio + perpX * bow),
        y: clampCoord(mcpPt.y + pDy * pipRatio + perpY * bow),
      };
      const dipPt: Point2D = {
        x: clampCoord(mcpPt.x + pDx * dipRatio + perpX * bow * 0.65),
        y: clampCoord(mcpPt.y + pDy * dipRatio + perpY * bow * 0.65),
      };

      const [mcpKey, pipKey, dipKey, tipKey] = fMeta.keys;

      updateArm((prevArm) => {
        const curHk = resolveArmHandKeypoints(prevArm, isLeft);
        return {
          ...prevArm,
          visible: true,
          handKeypoints: {
            ...curHk,
            [mcpKey]: mcpPt,
            [pipKey]: pipPt,
            [dipKey]: dipPt,
            [tipKey]: tipPt,
          },
        };
      });
      setPlacingStep('idle');
      setPlacingWristPt(null);
      setFingerFilter(activeF);
      setSelectedPoint(tipKey);
      setActionNotice(`已完成两点快速定${fMeta.zhLabel}，可直接拖动各关节精修`);
    }
  };

  const handleAiZoomRefineHand = async () => {
    const nativeImg =
      nativeImgRef.current &&
      nativeImgRef.current.naturalWidth > 0 &&
      nativeImgRef.current.naturalHeight > 0
        ? nativeImgRef.current
        : null;
    const src = sourceCanvas || previewCanvasRef.current;
    if (!nativeImg && !src) return;
    setIsAiRefining(true);
    setActionNotice(null);
    try {
      // Build generous union ROI framing forearm wrist approach, palm, and all 5 fingers (including pinky & edge crops)
      const foreApproach = {
        x: arm.wrist.x + (arm.elbow.x - arm.wrist.x) * 0.48,
        y: arm.wrist.y + (arm.elbow.y - arm.wrist.y) * 0.48,
      };
      const boxPts: Point2D[] = [arm.wrist, palmCenter, foreApproach];
      if (enabledFingerMeta.length > 0) {
        for (const fMeta of enabledFingerMeta) {
          boxPts.push(handKeypoints[fMeta.keys[0]], handKeypoints[fMeta.keys[3]]);
        }
      } else {
        boxPts.push(handKeypoints.thumbTip, handKeypoints.indexTip, handKeypoints.pinkyTip);
      }
      let bMinX = 1000;
      let bMaxX = 0;
      let bMinY = 1000;
      let bMaxY = 0;
      for (const bp of boxPts) {
        if (bp.x < bMinX) bMinX = bp.x;
        if (bp.x > bMaxX) bMaxX = bp.x;
        if (bp.y < bMinY) bMinY = bp.y;
        if (bp.y > bMaxY) bMaxY = bp.y;
      }
      const cx = (bMinX + bMaxX) * 0.5;
      const cy = (bMinY + bMaxY) * 0.5;
      const unionSpan = Math.max(bMaxX - bMinX, bMaxY - bMinY);
      const cropSpan = clampRange(Math.max(250, unionSpan * 1.95, handRadius * 7.0), 250, 760);
      const cropLeft = clampRange(cx - cropSpan * 0.5, 0, CANVAS_SIZE - cropSpan);
      const cropTop = clampRange(cy - cropSpan * 0.5, 0, CANVAS_SIZE - cropSpan);

      const elbowHint = {
        x: Math.round(((arm.elbow.x - cropLeft) / cropSpan) * 1000),
        y: Math.round(((arm.elbow.y - cropTop) / cropSpan) * 1000),
      };
      const truncHints: string[] = [];
      if (cropLeft <= 1) truncHints.push('left edge (crop left border IS photo left border)');
      else if (bMinX < 65) truncHints.push('left edge');
      if (cropLeft + cropSpan >= 999) {
        truncHints.push('right edge (crop right border IS photo right border)');
      } else if (bMaxX > 935) {
        truncHints.push('right edge');
      }
      if (cropTop <= 1) truncHints.push('top edge (crop top border IS photo top border)');
      else if (bMinY < 65) truncHints.push('top edge');
      if (cropTop + cropSpan >= 999) {
        truncHints.push('bottom edge (crop bottom border IS photo bottom border)');
      } else if (bMaxY > 935) {
        truncHints.push('bottom edge');
      }

      const ZOOM_SIZE = 768;
      const zoomCanvas = document.createElement('canvas');
      zoomCanvas.width = ZOOM_SIZE;
      zoomCanvas.height = ZOOM_SIZE;
      const zctx = zoomCanvas.getContext('2d');
      if (!zctx) throw new Error('Canvas 2D unavailable.');
      zctx.imageSmoothingEnabled = true;
      zctx.imageSmoothingQuality = 'high';
      if (nativeImg) {
        const cover = computeSquareCoverCrop(nativeImg.naturalWidth, nativeImg.naturalHeight);
        zctx.drawImage(
          nativeImg,
          cover.sx + (cropLeft / CANVAS_SIZE) * cover.sw,
          cover.sy + (cropTop / CANVAS_SIZE) * cover.sh,
          (cropSpan / CANVAS_SIZE) * cover.sw,
          (cropSpan / CANVAS_SIZE) * cover.sh,
          0,
          0,
          ZOOM_SIZE,
          ZOOM_SIZE
        );
      } else if (src) {
        const sx = (cropLeft / CANVAS_SIZE) * src.width;
        const sy = (cropTop / CANVAS_SIZE) * src.height;
        const sw = (cropSpan / CANVAS_SIZE) * src.width;
        const sh = (cropSpan / CANVAS_SIZE) * src.height;
        zctx.drawImage(src, sx, sy, sw, sh, 0, 0, ZOOM_SIZE, ZOOM_SIZE);
      }

      const zoomDataUrl = zoomCanvas.toDataURL('image/jpeg', 0.96);
      const res = await fetch('/api/refine-hand-zoom', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: zoomDataUrl,
          mimeType: 'image/jpeg',
          sideLabel: isLeft ? 'left' : 'right',
          viewerSideLabel: isViewerLeft
            ? 'viewer LEFT side of the image'
            : 'viewer RIGHT side of the image',
          speciesOrLabel: speciesOrLabel || 'character',
          elbowHint,
          edgeTruncatedHint: truncHints.length > 0 ? truncHints.join(', ') : undefined,
          fingerCountHint: arm.fingerCount !== undefined ? activeFingerCount : undefined,
          enabledFingersHint: arm.enabledFingers ? enabledFingersMap : undefined,
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        wrist?: Point2D;
        palmCenter?: Point2D;
        handRadius?: number;
        poseClass?: HandPoseClass;
        pinkyVisible?: boolean;
        edgeTruncated?: boolean;
        fingerCount?: number;
        enabledFingers?: Partial<Record<FingerGroup, boolean>>;
        handKeypoints?: HandKeypoints21;
      };
      if (!res.ok) {
        throw new Error(data.error || 'Zoomed hand detection failed.');
      }

      const mapBack = (pt: Point2D | undefined, fb: Point2D): Point2D => {
        if (!pt || !Number.isFinite(pt.x) || !Number.isFinite(pt.y)) return fb;
        return {
          x: clampCoord(cropLeft + (pt.x / 1000) * cropSpan),
          y: clampCoord(cropTop + (pt.y / 1000) * cropSpan),
        };
      };

      const hkWrist = data.handKeypoints?.wrist ? mapBack(data.handKeypoints.wrist, arm.wrist) : null;
      const mainWrist = mapBack(data.wrist, hkWrist ?? arm.wrist);
      const nextWrist =
        hkWrist && Math.hypot(mainWrist.x - hkWrist.x, mainWrist.y - hkWrist.y) <= 18
          ? {
              x: clampCoord((mainWrist.x + hkWrist.x) * 0.5),
              y: clampCoord((mainWrist.y + hkWrist.y) * 0.5),
            }
          : mainWrist;
      const nextPalm = mapBack(data.palmCenter, palmCenter);
      const nextRadius =
        typeof data.handRadius === 'number' && Number.isFinite(data.handRadius)
          ? clampRange(Math.round((data.handRadius / 1000) * cropSpan), 14, 135)
          : handRadius;
      const nextPose =
        data.poseClass && VALID_POSES.has(data.poseClass) ? data.poseClass : arm.poseClass;
      const nextCurls = getFingerCurlsForPose(nextPose);
      const fbHk = derivePoseHandKeypoints21(
        nextWrist,
        arm.elbow,
        isViewerLeft,
        nextPose,
        nextCurls,
        nextRadius,
        nextPalm
      );
      const rawHk = data.handKeypoints;
      let nextHk: HandKeypoints21 = rawHk
        ? {
            wrist: nextWrist,
            thumbMcp: mapBack(rawHk.thumbMcp, fbHk.thumbMcp),
            thumbPip: mapBack(rawHk.thumbPip, fbHk.thumbPip),
            thumbDip: mapBack(rawHk.thumbDip, fbHk.thumbDip),
            thumbTip: mapBack(rawHk.thumbTip, fbHk.thumbTip),
            indexMcp: mapBack(rawHk.indexMcp, fbHk.indexMcp),
            indexPip: mapBack(rawHk.indexPip, fbHk.indexPip),
            indexDip: mapBack(rawHk.indexDip, fbHk.indexDip),
            indexTip: mapBack(rawHk.indexTip, fbHk.indexTip),
            middleMcp: mapBack(rawHk.middleMcp, fbHk.middleMcp),
            middlePip: mapBack(rawHk.middlePip, fbHk.middlePip),
            middleDip: mapBack(rawHk.middleDip, fbHk.middleDip),
            middleTip: mapBack(rawHk.middleTip, fbHk.middleTip),
            ringMcp: mapBack(rawHk.ringMcp, fbHk.ringMcp),
            ringPip: mapBack(rawHk.ringPip, fbHk.ringPip),
            ringDip: mapBack(rawHk.ringDip, fbHk.ringDip),
            ringTip: mapBack(rawHk.ringTip, fbHk.ringTip),
            pinkyMcp: mapBack(rawHk.pinkyMcp, fbHk.pinkyMcp),
            pinkyPip: mapBack(rawHk.pinkyPip, fbHk.pinkyPip),
            pinkyDip: mapBack(rawHk.pinkyDip, fbHk.pinkyDip),
            pinkyTip: mapBack(rawHk.pinkyTip, fbHk.pinkyTip),
          }
        : fbHk;

      // Collapsed-pinky guard: separate pinky cleanly along ulnar arch if AI stacked it onto ring
      const ringTipDist = Math.hypot(
        nextHk.pinkyTip.x - nextHk.ringTip.x,
        nextHk.pinkyTip.y - nextHk.ringTip.y
      );
      const ringMcpDist = Math.hypot(
        nextHk.pinkyMcp.x - nextHk.ringMcp.x,
        nextHk.pinkyMcp.y - nextHk.ringMcp.y
      );
      const ulnarDx = nextHk.ringMcp.x - nextHk.middleMcp.x;
      const ulnarDy = nextHk.ringMcp.y - nextHk.middleMcp.y;
      const ulnarLen = Math.hypot(ulnarDx, ulnarDy);
      if (
        ringTipDist < Math.max(4, nextRadius * 0.14) &&
        ringMcpDist < Math.max(4, nextRadius * 0.16) &&
        ulnarLen >= 2
      ) {
        const ux = ulnarDx / ulnarLen;
        const uy = ulnarDy / ulnarLen;
        const step = Math.max(4, Math.min(ulnarLen * 0.85, nextRadius * 0.34));
        nextHk = {
          ...nextHk,
          pinkyMcp: {
            x: clampCoord(nextHk.ringMcp.x + ux * step),
            y: clampCoord(nextHk.ringMcp.y + uy * step),
          },
          pinkyPip: {
            x: clampCoord(nextHk.ringPip.x + ux * step * 0.95),
            y: clampCoord(nextHk.ringPip.y + uy * step * 0.95),
          },
          pinkyDip: {
            x: clampCoord(nextHk.ringDip.x + ux * step * 0.9),
            y: clampCoord(nextHk.ringDip.y + uy * step * 0.9),
          },
          pinkyTip: {
            x: clampCoord(nextHk.ringDip.x + ux * step * 0.92),
            y: clampCoord(nextHk.ringDip.y + uy * step * 0.92),
          },
        };
      }

      const hasUserCustomDigits = arm.fingerCount !== undefined || arm.enabledFingers !== undefined;
      const aiEnabledMap: Partial<Record<FingerGroup, boolean>> | undefined = data.enabledFingers
        ? {
            thumb: Boolean(data.enabledFingers.thumb),
            index: Boolean(data.enabledFingers.index),
            middle: Boolean(data.enabledFingers.middle),
            ring: Boolean(data.enabledFingers.ring),
            pinky: Boolean(data.enabledFingers.pinky),
          }
        : typeof data.fingerCount === 'number' && Number.isFinite(data.fingerCount)
          ? getDefaultEnabledFingersForCount(data.fingerCount)
          : undefined;
      const aiDigitCount = aiEnabledMap
        ? FINGER_GROUP_ORDER.filter((d) => aiEnabledMap[d] !== false).length
        : undefined;

      updateArm((prevArm) => ({
        ...prevArm,
        visible: true,
        confidence: 0.94,
        wrist: nextWrist,
        palmCenter: nextPalm,
        handRadius: nextRadius,
        fingerCount:
          prevArm.fingerCount !== undefined
            ? prevArm.fingerCount
            : aiDigitCount !== undefined && aiDigitCount < 5
              ? aiDigitCount
              : prevArm.fingerCount,
        enabledFingers:
          prevArm.enabledFingers !== undefined
            ? prevArm.enabledFingers
            : aiDigitCount !== undefined && aiDigitCount < 5
              ? aiEnabledMap
              : prevArm.enabledFingers,
        poseClass: nextPose,
        fingerCurls: nextCurls,
        fingerJointAngles: getFingerJointAnglesForPose('neutral'),
        handKeypoints: nextHk,
      }));
      const extraHints: string[] = [];
      if (!hasUserCustomDigits && aiDigitCount !== undefined && aiDigitCount < 5) {
        extraHints.push(`检测到 ${aiDigitCount} 根可见手指/爪`);
      }
      if (data.edgeTruncated) extraHints.push('已贴边处理截断区域');
      if (data.pinkyVisible === false && (hasUserCustomDigits ? enabledFingersMap.pinky : (aiDigitCount ?? 5) >= 5)) {
        extraHints.push('小指较弱或遮挡，可使用「两点定指」快速标定');
      }
      setActionNotice(
        extraHints.length > 0
          ? `已完成放大区域识别（${extraHints.join('；')}）`
          : '已完成放大区域手部精准识别'
      );
    } catch (err: unknown) {
      setActionNotice(
        err instanceof Error ? err.message : '放大精识别失败，可使用「两点定手」手动框定'
      );
    } finally {
      setIsAiRefining(false);
    }
  };

  const handleApplyPosePreset = (pose: HandPoseClass) => {
    const nextCurls = getFingerCurlsForPose(pose);
    const nextJointAngles = getFingerJointAnglesForPose(pose);
    updateArm((prevArm) => ({
      ...prevArm,
      handKeypoints: prevArm.handKeypoints ?? resolveArmHandKeypoints(prevArm, isLeft),
      poseClass: pose,
      fingerCurls: nextCurls,
      fingerJointAngles: nextJointAngles,
    }));
    setActionNotice(`已套用预设姿态：${POSE_OPTIONS.find((p) => p.id === pose)?.zh ?? pose}`);
  };

  const handleFingerCurlChange = (finger: FingerGroup, val01: number) => {
    const clampedVal = clampRange(val01, 0, 1);
    const nextCurls: FingerCurls = {
      ...curls,
      [finger]: clampedVal,
    };
    const nextJointAng = curlToFingerJointAngles(clampedVal, finger === 'thumb');
    updateArm((prevArm) => {
      const baseAngles =
        prevArm.fingerJointAngles ?? getFingerJointAnglesForPose(prevArm.poseClass);
      return {
        ...prevArm,
        handKeypoints: prevArm.handKeypoints ?? resolveArmHandKeypoints(prevArm, isLeft),
        fingerCurls: nextCurls,
        fingerJointAngles: {
          ...baseAngles,
          [finger]: nextJointAng,
        },
      };
    });
  };

  const handleJointAngleChange = (
    finger: FingerGroup,
    joint: keyof FingerJointAnglesDeg,
    deg: number
  ) => {
    const clampedDeg = clampRange(Math.round(deg), -60, 90);
    updateArm((prevArm) => {
      const baseAngles =
        prevArm.fingerJointAngles ?? getFingerJointAnglesForPose(prevArm.poseClass);
      return {
        ...prevArm,
        handKeypoints: prevArm.handKeypoints ?? resolveArmHandKeypoints(prevArm, isLeft),
        fingerJointAngles: {
          ...baseAngles,
          [finger]: {
            ...baseAngles[finger],
            [joint]: clampedDeg,
          },
        },
      };
    });
  };

  const handleResetJointAngles = () => {
    const neutralCurls = getFingerCurlsForPose('neutral');
    const neutralAngles = getFingerJointAnglesForPose('neutral');
    updateArm((prevArm) => ({
      ...prevArm,
      poseClass: 'neutral',
      fingerCurls: neutralCurls,
      fingerJointAngles: neutralAngles,
    }));
    setActionNotice('已归零所有关节旋转角度，恢复静态绑定姿态');
  };

  const handleAutoFit21Pts = () => {
    const hasCustomPalm = Math.hypot(palmCenter.x - arm.wrist.x, palmCenter.y - arm.wrist.y) >= 6;
    const nextPalm: Point2D = hasCustomPalm
      ? palmCenter
      : {
          x: clampCoord(
            arm.wrist.x +
              ((arm.wrist.x - arm.elbow.x) /
                Math.max(12, Math.hypot(arm.wrist.x - arm.elbow.x, arm.wrist.y - arm.elbow.y))) *
                handRadius *
                0.72
          ),
          y: clampCoord(
            arm.wrist.y +
              ((arm.wrist.y - arm.elbow.y) /
                Math.max(12, Math.hypot(arm.wrist.x - arm.elbow.x, arm.wrist.y - arm.elbow.y))) *
                handRadius *
                0.72
          ),
        };
    const neutralCurls = getFingerCurlsForPose('neutral');
    const nextHk = derivePoseHandKeypoints21(
      arm.wrist,
      arm.elbow,
      isViewerLeft,
      'neutral',
      neutralCurls,
      handRadius,
      nextPalm
    );
    updateArm((prevArm) => ({
      ...prevArm,
      palmCenter: nextPalm,
      poseClass: 'neutral',
      fingerCurls: neutralCurls,
      fingerJointAngles: getFingerJointAnglesForPose('neutral'),
      handKeypoints: nextHk,
    }));
    setActionNotice('已沿手腕→掌心方向重新贴合 21 个绑定关键点');
  };

  const handleFlipThumbSide = () => {
    // Reflect all 20 finger joints across the wrist -> palmCenter axis
    const axX = palmCenter.x - arm.wrist.x;
    const axY = palmCenter.y - arm.wrist.y;
    const axLen = Math.hypot(axX, axY);
    const ux = axLen >= 3 ? axX / axLen : axisUx;
    const uy = axLen >= 3 ? axY / axLen : axisUy;
    const reflectPt = (pt: Point2D): Point2D => {
      const vx = pt.x - arm.wrist.x;
      const vy = pt.y - arm.wrist.y;
      const proj = vx * ux + vy * uy;
      const rx = arm.wrist.x + 2 * proj * ux - vx;
      const ry = arm.wrist.y + 2 * proj * uy - vy;
      return { x: clampCoord(rx), y: clampCoord(ry) };
    };
    const nextHk: HandKeypoints21 = {
      wrist: { ...arm.wrist },
      thumbMcp: reflectPt(handKeypoints.thumbMcp),
      thumbPip: reflectPt(handKeypoints.thumbPip),
      thumbDip: reflectPt(handKeypoints.thumbDip),
      thumbTip: reflectPt(handKeypoints.thumbTip),
      indexMcp: reflectPt(handKeypoints.indexMcp),
      indexPip: reflectPt(handKeypoints.indexPip),
      indexDip: reflectPt(handKeypoints.indexDip),
      indexTip: reflectPt(handKeypoints.indexTip),
      middleMcp: reflectPt(handKeypoints.middleMcp),
      middlePip: reflectPt(handKeypoints.middlePip),
      middleDip: reflectPt(handKeypoints.middleDip),
      middleTip: reflectPt(handKeypoints.middleTip),
      ringMcp: reflectPt(handKeypoints.ringMcp),
      ringPip: reflectPt(handKeypoints.ringPip),
      ringDip: reflectPt(handKeypoints.ringDip),
      ringTip: reflectPt(handKeypoints.ringTip),
      pinkyMcp: reflectPt(handKeypoints.pinkyMcp),
      pinkyPip: reflectPt(handKeypoints.pinkyPip),
      pinkyDip: reflectPt(handKeypoints.pinkyDip),
      pinkyTip: reflectPt(handKeypoints.pinkyTip),
    };
    updateArm((prevArm) => ({
      ...prevArm,
      handKeypoints: nextHk,
    }));
    setActionNotice('已沿手掌中轴翻转拇指与小指朝向');
  };

  const handleMirrorToOppositeHand = () => {
    const targetSide: HandSide = isLeft ? 'right' : 'left';
    const targetArmKey: 'leftArm' | 'rightArm' = targetSide === 'left' ? 'leftArm' : 'rightArm';
    const targetHandVisKey: 'leftHand' | 'rightHand' =
      targetSide === 'left' ? 'leftHand' : 'rightHand';
    const mirrorX = (x: number) => clampCoord(bodyRig.anchors.chestCenter.x * 2 - x);

    const srcArm = bodyRig.anchors[armKey];
    const srcHk = resolveArmHandKeypoints(srcArm, isLeft);
    const srcPalm = resolvePalmCenter(srcArm);
    const dstCurArm = bodyRig.anchors[targetArmKey];

    const mirroredWrist: Point2D = { x: mirrorX(srcArm.wrist.x), y: srcArm.wrist.y };
    const mirroredPalm: Point2D = { x: mirrorX(srcPalm.x), y: srcPalm.y };
    const mirroredHk: HandKeypoints21 = {
      wrist: mirroredWrist,
      thumbMcp: { x: mirrorX(srcHk.thumbMcp.x), y: srcHk.thumbMcp.y },
      thumbPip: { x: mirrorX(srcHk.thumbPip.x), y: srcHk.thumbPip.y },
      thumbDip: { x: mirrorX(srcHk.thumbDip.x), y: srcHk.thumbDip.y },
      thumbTip: { x: mirrorX(srcHk.thumbTip.x), y: srcHk.thumbTip.y },
      indexMcp: { x: mirrorX(srcHk.indexMcp.x), y: srcHk.indexMcp.y },
      indexPip: { x: mirrorX(srcHk.indexPip.x), y: srcHk.indexPip.y },
      indexDip: { x: mirrorX(srcHk.indexDip.x), y: srcHk.indexDip.y },
      indexTip: { x: mirrorX(srcHk.indexTip.x), y: srcHk.indexTip.y },
      middleMcp: { x: mirrorX(srcHk.middleMcp.x), y: srcHk.middleMcp.y },
      middlePip: { x: mirrorX(srcHk.middlePip.x), y: srcHk.middlePip.y },
      middleDip: { x: mirrorX(srcHk.middleDip.x), y: srcHk.middleDip.y },
      middleTip: { x: mirrorX(srcHk.middleTip.x), y: srcHk.middleTip.y },
      ringMcp: { x: mirrorX(srcHk.ringMcp.x), y: srcHk.ringMcp.y },
      ringPip: { x: mirrorX(srcHk.ringPip.x), y: srcHk.ringPip.y },
      ringDip: { x: mirrorX(srcHk.ringDip.x), y: srcHk.ringDip.y },
      ringTip: { x: mirrorX(srcHk.ringTip.x), y: srcHk.ringTip.y },
      pinkyMcp: { x: mirrorX(srcHk.pinkyMcp.x), y: srcHk.pinkyMcp.y },
      pinkyPip: { x: mirrorX(srcHk.pinkyPip.x), y: srcHk.pinkyPip.y },
      pinkyDip: { x: mirrorX(srcHk.pinkyDip.x), y: srcHk.pinkyDip.y },
      pinkyTip: { x: mirrorX(srcHk.pinkyTip.x), y: srcHk.pinkyTip.y },
    };

    onChangeBodyRig({
      ...bodyRig,
      source: 'manual',
      detected: true,
      hasVisibleArms: true,
      ikTargets: undefined,
      partVisibility: {
        ...bodyRig.partVisibility,
        [targetHandVisKey]: bodyRig.partVisibility[handVisKey],
      },
      anchors: {
        ...bodyRig.anchors,
        [targetArmKey]: {
          ...dstCurArm,
          wrist: mirroredWrist,
          palmCenter: mirroredPalm,
          handRadius,
          forearmWidth,
          sleeveLengthRatio,
          fingerCount: srcArm.fingerCount,
          enabledFingers: srcArm.enabledFingers ? { ...srcArm.enabledFingers } : undefined,
          poseClass: srcArm.poseClass,
          fingerCurls: { ...curls },
          fingerJointAngles: JSON.parse(JSON.stringify(fingerJointAngles)) as HandJointAnglesDeg,
          handKeypoints: mirroredHk,
          visible: srcArm.visible,
        },
      },
    });
    setActionNotice(`已沿躯干中轴镜像复制到${targetSide === 'left' ? '左手' : '右手'}`);
  };

  const handleResetCurrentHand = () => {
    const fbRig = buildDefaultBodyRigFromFace(landmarks);
    const fbArm = fbRig.anchors[armKey];
    updateArm((prevArm) => ({
      ...prevArm,
      wrist: { ...fbArm.wrist },
      palmCenter: fbArm.palmCenter ? { ...fbArm.palmCenter } : undefined,
      handRadius: fbArm.handRadius,
      forearmWidth: fbArm.forearmWidth,
      poseClass: fbArm.poseClass,
      fingerCurls: fbArm.fingerCurls ? { ...fbArm.fingerCurls } : undefined,
      fingerJointAngles: getFingerJointAnglesForPose('neutral'),
      handKeypoints: fbArm.handKeypoints
        ? (JSON.parse(JSON.stringify(fbArm.handKeypoints)) as HandKeypoints21)
        : undefined,
    }));
    setActionNotice(`已重置${isLeft ? '左手' : '右手'}锚点至默认人体比例`);
  };

  const handleRevertModalChanges = () => {
    if (!initialSnapshotRef.current) return;
    onChangeBodyRig(JSON.parse(JSON.stringify(initialSnapshotRef.current)) as BodyRigState);
    setActionNotice('已撤销本次打开后的所有手部修改');
  };

  const handleSwitchSide = (nextSide: HandSide) => {
    setSide(nextSide);
    setPlacingStep('idle');
    setPlacingWristPt(null);
    setActionNotice(null);
    focusOnHand(bodyRig, nextSide);
  };

  const handleSetFingerCount = (count: number) => {
    const safeCount = clampRange(Math.round(count), 0, 5);
    const nextEnabled = getDefaultEnabledFingersForCount(safeCount);
    updateArm((prevArm) => ({
      ...prevArm,
      fingerCount: safeCount,
      enabledFingers: nextEnabled,
    }));
    if (fingerFilter !== 'all' && !nextEnabled[fingerFilter]) {
      setFingerFilter('all');
    }
    if (jointAngleFilter !== 'all' && !nextEnabled[jointAngleFilter]) {
      setJointAngleFilter('all');
    }
    if (!nextEnabled[placingFinger]) {
      const firstActive = FINGER_GROUP_ORDER.find((f) => nextEnabled[f]) ?? 'thumb';
      setPlacingFinger(firstActive);
      if (isPlacingFinger) {
        setPlacingStep('idle');
        setPlacingWristPt(null);
      }
    }
    setActionNotice(
      safeCount === 0
        ? `已设为无分指手爪（0 指），仅保留手腕与掌心整体动作`
        : `已设定${isLeft ? '左手' : '右手'}为 ${safeCount} 根手指（可下方单独开关任意指位）`
    );
  };

  const handleToggleDigit = (digit: FingerGroup) => {
    const nextEnabled: Record<FingerGroup, boolean> = {
      ...enabledFingersMap,
      [digit]: !enabledFingersMap[digit],
    };
    const nextCount = FINGER_GROUP_ORDER.filter((d) => nextEnabled[d]).length;
    updateArm((prevArm) => ({
      ...prevArm,
      fingerCount: nextCount,
      enabledFingers: nextEnabled,
    }));
    if (!nextEnabled[digit]) {
      if (fingerFilter === digit) setFingerFilter('all');
      if (jointAngleFilter === digit) setJointAngleFilter('all');
      if (placingFinger === digit) {
        const firstActive = FINGER_GROUP_ORDER.find((f) => nextEnabled[f]) ?? 'thumb';
        setPlacingFinger(firstActive);
        if (isPlacingFinger) {
          setPlacingStep('idle');
          setPlacingWristPt(null);
        }
      }
      if (selectedPoint !== 'wrist' && selectedPoint !== 'palmCenter') {
        const meta = FINGER_META.find((m) => m.id === digit);
        if (meta && meta.keys.includes(selectedPoint)) {
          setSelectedPoint('palmCenter');
        }
      }
    }
    const label = FINGER_META.find((m) => m.id === digit)?.zhLabel ?? digit;
    setActionNotice(
      nextEnabled[digit]
        ? `已启用${label}（当前共 ${nextCount} 指）`
        : `已关闭${label}骨骼绑定（当前共 ${nextCount} 指）`
    );
  };

  const keypointRows = getAllKeypointIds(fingerFilter, enabledFingersMap);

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
        <header className="vf-safe-t vf-safe-x flex shrink-0 flex-wrap items-center justify-between gap-2 sm:gap-3 border-b border-slate-200 bg-white px-3.5 py-2.5 sm:px-5 sm:py-3">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <div className="flex h-8 w-8 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
              <Hand className="h-4 w-4 sm:h-4.5 sm:w-4.5" />
            </div>
            <div className="min-w-0">
              <h2 className="truncate text-sm font-semibold text-slate-900">
                Hand Anchor Studio · 手部 21 点精调
              </h2>
              <p className="hidden sm:block truncate text-xs text-slate-500">
                Wrist · Palm Center · 20 Finger Joints · Cutout Capsule (0–1000 Space)
              </p>
            </div>
          </div>

          {/* Left / Right Hand Selector with Viewer Side Indicator */}
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100/80 p-0.5 max-w-full overflow-x-auto no-scrollbar">
            {(
              [
                {
                  id: 'left' as const,
                  label: `Left Arm (${leftViewerHint})`,
                  dot: '#22d3ee',
                },
                {
                  id: 'right' as const,
                  label: `Right Arm (${rightViewerHint})`,
                  dot: '#fb923c',
                },
              ]
            ).map((item) => {
              const active = side === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSwitchSide(item.id)}
                  aria-pressed={active}
                  className={`inline-flex min-h-11 sm:min-h-[34px] items-center gap-1.5 rounded-md px-2.5 sm:px-3 py-1 text-[11px] sm:text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <span
                    className="h-2 w-2 rounded-full shrink-0"
                    style={{ backgroundColor: item.dot }}
                  />
                  {item.label}
                </button>
              );
            })}
          </div>

          {/* Right Header Actions */}
          <div className="flex items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={handleRevertModalChanges}
              className="inline-flex min-h-11 sm:min-h-[34px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 sm:px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
            >
              <Undo2 className="h-3.5 w-3.5" />
              <span>Revert</span>
              <span className="hidden sm:inline">还原</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="inline-flex min-h-11 sm:min-h-[34px] items-center gap-1.5 rounded-lg bg-blue-600 px-3 sm:px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 whitespace-nowrap cursor-pointer"
            >
              <Check className="h-3.5 w-3.5" />
              <span>Done</span>
              <span className="hidden sm:inline">完成</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭手部锚点精调 Close" title="关闭 (Esc)"
              className="flex h-11 w-11 sm:h-9 sm:w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* Main 2-Column Workspace */}
        <div className="vf-hand-workspace flex min-h-0 flex-1 flex-col overflow-hidden lg:grid lg:grid-cols-12">
          {/* Left: Interactive Zoomed Viewport */}
          <div className="vf-hand-left flex shrink-0 flex-col bg-slate-950 lg:min-h-0 lg:col-span-7">
            {/* Stage Controls */}
            <div className="vf-chiprow vf-scroll flex flex-nowrap sm:flex-wrap items-center justify-between gap-2 overflow-x-auto no-scrollbar border-b border-slate-800 bg-slate-900 px-3 py-2 text-xs text-slate-200">
              <div className="flex shrink-0 sm:flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    if (placingStep === 'wrist' || placingStep === 'tip') {
                      setPlacingStep('idle');
                      setPlacingWristPt(null);
                    } else {
                      setPlacingWristPt(null);
                      setPlacingStep('wrist');
                      setZoom((z) => Math.max(z, 2.0));
                      setActionNotice('1/2 请点击图像中真实的手腕折痕中心位置');
                    }
                  }}
                  title="Two-click quick hand alignment: click Wrist then Middle Fingertip"
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    placingStep === 'wrist' || placingStep === 'tip'
                      ? 'bg-rose-600 text-white'
                      : 'bg-emerald-600/25 text-emerald-200 hover:bg-emerald-600/40'
                  }`}
                >
                  <MousePointerClick className="h-3 w-3" />
                  {placingStep === 'wrist'
                    ? '1/2 点击手腕...'
                    : placingStep === 'tip'
                      ? '2/2 点击指尖...'
                      : 'Place Hand 两点定手'}
                </button>
                {/* 两点定指: 5根手指全支持 (大拇指、食指、中指、无名指、小指) */}
                <div className="inline-flex items-center rounded-md border border-slate-700 bg-slate-800/90 p-0.5 shadow-xs">
                  <button
                    type="button"
                    onClick={() => handleStartPlaceFinger(placingFinger)}
                    title={`两点快速定指 (当前: ${currentPlacingFingerMeta.zhLabel})：先点指根(MCP)，再点指尖(Tip)`}
                    className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                      isPlacingFinger
                        ? 'bg-amber-500 text-slate-950 font-bold'
                        : 'text-amber-300 hover:bg-white/10'
                    }`}
                  >
                    <MousePointerClick className="h-3 w-3" />
                    {isPlacingFinger
                      ? (placingStep === 'fingerMcp' || placingStep === 'pinkyMcp'
                          ? `1/2 ${currentPlacingFingerMeta.zhLabel}根...`
                          : `2/2 ${currentPlacingFingerMeta.zhLabel}尖...`)
                      : '两点定指'}
                  </button>
                  <div className="mx-0.5 h-3.5 w-px bg-slate-700" />
                  <div className="flex items-center gap-0.5">
                    {enabledFingerMeta.length === 0 ? (
                      <span className="px-1.5 text-[10px] text-slate-400 whitespace-nowrap">0 指模式</span>
                    ) : (
                      enabledFingerMeta.map((fMeta) => {
                        const isActive = isPlacingFinger && activePlacingFingerId === fMeta.id;
                        return (
                          <button
                            key={fMeta.id}
                            type="button"
                            onClick={() => handleStartPlaceFinger(fMeta.id)}
                            title={`两点快速定${fMeta.zhLabel} (${fMeta.label})：先点击指根，再点击指尖`}
                            className={`rounded px-1.5 py-0.5 text-[11px] font-bold transition-all whitespace-nowrap cursor-pointer ${
                              isActive
                                ? 'bg-white text-slate-950 shadow-sm ring-1 ring-white'
                                : 'hover:bg-white/15'
                            }`}
                            style={{
                              color: isActive ? undefined : fMeta.color,
                            }}
                          >
                            {isActive
                              ? (placingStep === 'fingerMcp' || placingStep === 'pinkyMcp'
                                  ? `1/2 ${fMeta.zhLabel}`
                                  : `2/2 ${fMeta.zhLabel}`)
                              : fMeta.zhLabel}
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => focusOnHand(bodyRig, side)}
                  className="inline-flex items-center gap-1 rounded-md bg-blue-600/20 px-2 py-1 text-[11px] font-medium text-blue-300 hover:bg-blue-600/35 whitespace-nowrap cursor-pointer"
                >
                  <Crosshair className="h-3 w-3" />
                  Focus 聚焦
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setZoom(1);
                    setPan({ x: 0, y: 0 });
                  }}
                  className="inline-flex items-center gap-1 rounded-md bg-slate-800 px-2 py-1 text-[11px] font-medium text-slate-300 hover:bg-slate-700 whitespace-nowrap cursor-pointer"
                >
                  <Maximize2 className="h-3 w-3" />
                  1x
                </button>
                <div className="inline-flex items-center rounded-md border border-slate-700 bg-slate-800/80">
                  <button
                    type="button"
                    onClick={() => setZoom((z) => clampRange(Math.round((z - 0.5) * 10) / 10, 1, 6))}
                    aria-label="Zoom out"
                    className="px-1.5 py-1 text-slate-300 hover:text-white cursor-pointer"
                  >
                    <ZoomOut className="h-3 w-3" />
                  </button>
                  <span className="px-1.5 font-mono text-[11px] tabular-nums text-slate-200">
                    {zoom.toFixed(1)}x
                  </span>
                  <button
                    type="button"
                    onClick={() => setZoom((z) => clampRange(Math.round((z + 0.5) * 10) / 10, 1, 6))}
                    aria-label="Zoom in"
                    className="px-1.5 py-1 text-slate-300 hover:text-white cursor-pointer"
                  >
                    <ZoomIn className="h-3 w-3" />
                  </button>
                </div>
              </div>

              <div className="flex shrink-0 sm:flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setMode(isFadedSubject ? 'off' : 'subject')}
                  aria-pressed={isFadedSubject}
                  title="淡化主角底图颜色以突出显示手部21点锚点与骨骼线条 (快捷键 H 切换)"
                  className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    isFadedSubject
                      ? 'bg-amber-500 text-slate-950 font-bold'
                      : 'text-amber-300/80 hover:bg-amber-500/20'
                  }`}
                >
                  <Eye className="h-3 w-3" />
                  淡化主角 {isFadedSubject ? '开' : '关'}
                </button>
                <button
                  type="button"
                  onClick={() => setMode(isFadedAnchors ? 'off' : 'anchors')}
                  aria-pressed={isFadedAnchors}
                  title="淡化手部锚点与骨骼线条，主角底图加深以看清真实手指纹理 (快捷键 H 切换)"
                  className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    isFadedAnchors
                      ? 'bg-cyan-400 text-slate-950 font-bold'
                      : 'text-cyan-300/80 hover:bg-cyan-500/20'
                  }`}
                >
                  <Eye className="h-3 w-3" />
                  淡化锚点 {isFadedAnchors ? '开' : '关'}
                </button>
                {isFadedSubject && (
                  <div className="flex items-center gap-1 rounded bg-slate-800/90 px-1.5 py-0.5 border border-slate-700">
                    <span className="text-[10px] text-amber-200">底图亮度:</span>
                    <input
                      type="range"
                      min={0.1}
                      max={0.9}
                      step={0.05}
                      value={currentOpacity}
                      onChange={(e) => handleOpacityChange(Number(e.target.value))}
                      className="h-1.5 w-24 sm:w-16 cursor-pointer accent-amber-400"
                      title={`主角底图透明度: ${Math.round(currentOpacity * 100)}%`}
                    />
                    <span className="font-mono text-[10px] text-amber-200 tabular-nums">
                      {Math.round(currentOpacity * 100)}%
                    </span>
                  </div>
                )}
                {isFadedAnchors && (
                  <div className="flex items-center gap-1 rounded bg-slate-800/90 px-1.5 py-0.5 border border-slate-700">
                    <span className="text-[10px] text-cyan-200">锚点浓淡:</span>
                    <input
                      type="range"
                      min={0.05}
                      max={0.85}
                      step={0.05}
                      value={currentAnchorOpacity}
                      onChange={(e) => handleAnchorOpacityChange(Number(e.target.value))}
                      className="h-1.5 w-24 sm:w-16 cursor-pointer accent-cyan-400"
                      title={`锚点与线条透明度: ${Math.round(currentAnchorOpacity * 100)}%`}
                    />
                    <span className="font-mono text-[10px] text-cyan-200 tabular-nums">
                      {Math.round(currentAnchorOpacity * 100)}%
                    </span>
                  </div>
                )}
                <div className="mx-0.5 h-3.5 w-px bg-slate-700" />
                <button
                  type="button"
                  onClick={() => setRigidHandMove((v) => !v)}
                  aria-pressed={rigidHandMove}
                  title="Drag Wrist or Palm Center to translate all 21 hand points together"
                  className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    rigidHandMove
                      ? 'bg-emerald-500/25 text-emerald-200'
                      : 'bg-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {rigidHandMove ? 'Rigid 整手平移' : 'Solo 单点'}
                </button>
                <button
                  type="button"
                  onClick={() => setChainFollow((v) => !v)}
                  aria-pressed={chainFollow}
                  title="Dragging MCP/PIP moves distal finger joints together"
                  className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    chainFollow
                      ? 'bg-amber-500/25 text-amber-200'
                      : 'bg-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {chainFollow ? 'Chain 指节联动' : 'Joint 独立'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowCapsulePreview((v) => !v)}
                  aria-pressed={showCapsulePreview}
                  title="显示/隐藏手掌抠图胶囊范围预览"
                  className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    showCapsulePreview
                      ? 'bg-cyan-500/25 text-cyan-200'
                      : 'bg-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Capsule 范围
                </button>
                <button
                  type="button"
                  onClick={() => setShowJointLabels((v) => !v)}
                  aria-pressed={showJointLabels}
                  title="显示/隐藏全部关节点名称标签"
                  className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    showJointLabels
                      ? 'bg-violet-500/25 text-violet-200'
                      : 'bg-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Labels
                </button>
              </div>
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

                  {/* Hand Cutout / Erase Capsule + Finger Bone Envelope Preview */}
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

                  {/* Draggable Palm Radius Ring + Outer Handle */}
                  <circle
                    cx={palmCenter.x}
                    cy={palmCenter.y}
                    r={handRadius}
                    fill="none"
                    stroke={handThemeColor}
                    strokeWidth={1.5 * invScale}
                    opacity={0.55}
                    pointerEvents="none"
                  />
                  <g
                    transform={`translate(${clampCoord(palmCenter.x + handRadius)}, ${palmCenter.y})`}
                    onPointerDown={(e) => {
                      if (placingStep !== 'idle') return;
                      e.preventDefault();
                      e.stopPropagation();
                      dragRef.current = { kind: 'radius', pointerId: e.pointerId };
                    }}
                    className="cursor-ew-resize"
                  >
                    <circle r={handHitR(20)} fill="transparent" />
                    <title>拖拽调整手掌包裹半径</title>
                    <rect
                      x={-4.5 * invScale}
                      y={-4.5 * invScale}
                      width={9 * invScale}
                      height={9 * invScale}
                      rx={2 * invScale}
                      fill="#0f172a"
                      stroke={handThemeColor}
                      strokeWidth={1.8 * invScale}
                    />
                  </g>

                  {/* Active Finger Bone Chains & Interactive Keypoints (focused finger rendered last & highlighted) */}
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

                  {/* Palm Center Handle */}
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

                  {/* Wrist Handle */}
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
                  </g>
                </svg>
              </div>
            </div>

            {/* Bottom Precision Nudge Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 bg-slate-900 px-3 py-2 sm:px-4 sm:py-2.5 text-xs text-slate-200">
              <div className="flex flex-1 items-center gap-2.5 sm:gap-3 min-w-0">
                <span className="truncate font-medium text-slate-100">{JOINT_LABELS[selectedPoint]}</span>
                <span className="shrink-0 font-mono text-[11px] tabular-nums text-cyan-300">
                  X: {selectedCoord.x} · Y: {selectedCoord.y}
                </span>
                <span className="hidden md:inline shrink-0 text-[10px] text-slate-400">
                  拖拽锚点或用方向键微调（Shift 粗调）
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                <div className="inline-flex rounded-md border border-slate-700 bg-slate-800 p-0.5 text-[11px]">
                  {([1, 5] as const).map((step) => (
                    <button
                      key={step}
                      type="button"
                      onClick={() => setNudgeStep(step)}
                      className={`min-h-[30px] rounded px-2 py-0.5 font-mono tabular-nums cursor-pointer ${
                        nudgeStep === step
                          ? 'bg-blue-600 text-white'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      {step}px
                    </button>
                  ))}
                </div>
                <div className="inline-flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() =>
                      moveHandPoint(selectedPoint, {
                        x: selectedCoord.x - nudgeStep,
                        y: selectedCoord.y,
                      })
                    }
                    aria-label="Nudge left"
                    className="flex h-11 w-11 sm:h-8 sm:w-8 items-center justify-center rounded border border-slate-700 bg-slate-800 hover:bg-slate-700 active:bg-slate-600 cursor-pointer"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      moveHandPoint(selectedPoint, {
                        x: selectedCoord.x,
                        y: selectedCoord.y - nudgeStep,
                      })
                    }
                    aria-label="Nudge up"
                    className="flex h-11 w-11 sm:h-8 sm:w-8 items-center justify-center rounded border border-slate-700 bg-slate-800 hover:bg-slate-700 active:bg-slate-600 cursor-pointer"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      moveHandPoint(selectedPoint, {
                        x: selectedCoord.x,
                        y: selectedCoord.y + nudgeStep,
                      })
                    }
                    aria-label="Nudge down"
                    className="flex h-11 w-11 sm:h-8 sm:w-8 items-center justify-center rounded border border-slate-700 bg-slate-800 hover:bg-slate-700 active:bg-slate-600 cursor-pointer"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      moveHandPoint(selectedPoint, {
                        x: selectedCoord.x + nudgeStep,
                        y: selectedCoord.y,
                      })
                    }
                    aria-label="Nudge right"
                    className="flex h-11 w-11 sm:h-8 sm:w-8 items-center justify-center rounded border border-slate-700 bg-slate-800 hover:bg-slate-700 active:bg-slate-600 cursor-pointer"
                  >
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Right: Precision Hand Calibration Inspector */}
          <div className="vf-hand-inspector vf-scroll vf-safe-b min-h-0 flex-1 overflow-y-auto border-t border-slate-200 bg-white lg:col-span-5 lg:border-t-0 lg:border-l">
            <div className="divide-y divide-slate-200">
              {/* Section 1: State & Quick Calibration Actions */}
              <section className="p-3.5 sm:p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-900">
                    {isLeft ? 'Left Arm 状态与精定位' : 'Right Arm 状态与精定位'} ·{' '}
                    {isViewerLeft ? '画面左侧' : '画面右侧'}
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        const nextVis = !isHandVisible;
                        onChangeBodyRig({
                          ...bodyRig,
                          source: 'manual',
                          partVisibility: {
                            ...bodyRig.partVisibility,
                            [handVisKey]: nextVis,
                          },
                          anchors: {
                            ...bodyRig.anchors,
                            [armKey]: {
                              ...arm,
                              visible: nextVis ? true : arm.visible,
                            },
                          },
                        });
                      }}
                      className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-medium whitespace-nowrap cursor-pointer ${
                        isHandVisible
                          ? 'bg-slate-900 text-white'
                          : 'border border-slate-200 bg-white text-slate-500'
                      }`}
                    >
                      {isHandVisible ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
                      {isHandVisible ? 'Visible 显示' : 'Hidden 隐藏'}
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        updateArm((prev) => ({
                          ...prev,
                          zLayer:
                            prev.zLayer === 'behind-torso' ? 'front-of-torso' : 'behind-torso',
                        }))
                      }
                      className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                    >
                      层深: {arm.zLayer === 'behind-torso' ? '躯干后方' : '躯干前方'}
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleAiZoomRefineHand}
                    disabled={isAiRefining}
                    className="inline-flex items-center gap-1 rounded-md bg-blue-600 px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap cursor-pointer"
                  >
                    {isAiRefining ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <Sparkles className="h-3 w-3" />
                    )}
                    {isAiRefining ? 'AI 放大识别中...' : 'AI 放大精识别此手'}
                  </button>
                  <button
                    type="button"
                    onClick={handleAutoFit21Pts}
                    className="inline-flex items-center gap-1 rounded-md bg-blue-50 px-2.5 py-1.5 text-[11px] font-medium text-blue-700 hover:bg-blue-100 whitespace-nowrap cursor-pointer"
                  >
                    Auto-Fit 21 Pts 沿掌贴合
                  </button>
                  <button
                    type="button"
                    onClick={handleFlipThumbSide}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                  >
                    Flip Thumb 翻转拇指侧
                  </button>
                  <button
                    type="button"
                    onClick={handleMirrorToOppositeHand}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                  >
                    <FlipHorizontal2 className="h-3 w-3" />
                    Mirror 镜像另一侧
                  </button>
                  <button
                    type="button"
                    onClick={handleResetCurrentHand}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-600 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Reset 重置
                  </button>
                </div>

                <div className="flex items-center justify-between gap-2 text-xs">
                  <label htmlFor="hand-occlusion-select" className="text-slate-600">
                    Occlusion 遮挡模式
                  </label>
                  <select
                    id="hand-occlusion-select"
                    value={arm.occludedBy ?? 'none'}
                    onChange={(e) =>
                      updateArm((prev) => ({
                        ...prev,
                        occludedBy: e.target.value as ArmSkeletonState['occludedBy'],
                      }))
                    }
                    className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-800 focus:border-blue-500 focus:outline-none"
                  >
                    <option value="none">None · 无遮挡</option>
                    <option value="torso">Torso · 躯干遮挡</option>
                    <option value="desk">Desk · 桌面遮挡</option>
                    <option value="clothing">Clothing · 衣袖/衣物</option>
                    <option value="crossed-hand">Crossed Hand · 双手交叉</option>
                  </select>
                </div>

                {actionNotice && (
                  <p className="text-[11px] font-medium text-blue-700">{actionNotice}</p>
                )}
              </section>

              {/* Section 2: Capsule Geometry & Root Coordinates */}
              <section className="p-3.5 sm:p-4 space-y-3">
                <h3 className="text-xs font-semibold text-slate-900">
                  手掌胶囊尺寸与腕/掌中心 · Capsule &amp; Root
                </h3>

                <div className="space-y-2.5 text-xs">
                  <div>
                    <div className="mb-1 flex items-center justify-between">
                      <span className="text-slate-600">Hand Radius · 手掌包裹半径</span>
                      <span className="font-mono tabular-nums text-slate-900">{handRadius}px</span>
                    </div>
                    <input
                      aria-label="Hand Radius"
                      type="range"
                      min={14}
                      max={135}
                      step={1}
                      value={handRadius}
                      onChange={(e) =>
                        updateArm((prev) => ({ ...prev, handRadius: Number(e.target.value) }))
                      }
                      className="h-1.5 w-full cursor-pointer"
                    />
                  </div>

                  <div>
                    <div className="mb-1 flex items-center justify-between">
                      <span className="text-slate-600">Forearm / Wrist Width · 腕部宽度</span>
                      <span className="font-mono tabular-nums text-slate-900">
                        {forearmWidth}px
                      </span>
                    </div>
                    <input
                      aria-label="Forearm Width"
                      type="range"
                      min={14}
                      max={85}
                      step={1}
                      value={forearmWidth}
                      onChange={(e) =>
                        updateArm((prev) => ({ ...prev, forearmWidth: Number(e.target.value) }))
                      }
                      className="h-1.5 w-full cursor-pointer"
                    />
                  </div>

                  <div>
                    <div className="mb-1 flex items-center justify-between">
                      <span className="text-slate-600">Sleeve Ratio · 袖口位置比例</span>
                      <span className="font-mono tabular-nums text-slate-900">
                        {Math.round(sleeveLengthRatio * 100)}%
                      </span>
                    </div>
                    <input
                      aria-label="Sleeve Length Ratio"
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={sleeveLengthRatio}
                      onChange={(e) =>
                        updateArm((prev) => ({
                          ...prev,
                          sleeveLengthRatio: Number(e.target.value),
                        }))
                      }
                      className="h-1.5 w-full cursor-pointer"
                    />
                  </div>
                </div>

                {/* Direct Wrist & Palm Center inputs + quick Wrist solo vs rigid toggle */}
                <div className="grid grid-cols-2 gap-3 pt-1 text-xs">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-1">
                      <button
                        type="button"
                        onClick={() => setSelectedPoint('wrist')}
                        className={`text-left text-[11px] font-medium cursor-pointer ${
                          selectedPoint === 'wrist' ? 'text-blue-600' : 'text-slate-600'
                        }`}
                      >
                        Wrist 手腕 (X, Y)
                      </button>
                      <button
                        type="button"
                        onClick={() => setWristSoloMove((v) => !v)}
                        title="Toggle whether dragging Wrist shifts only Wrist (recommended) or all 21 points"
                        className={`rounded px-1.5 py-0.5 text-[10px] font-medium cursor-pointer ${
                          wristSoloMove
                            ? 'bg-amber-50 text-amber-700'
                            : 'bg-emerald-50 text-emerald-700'
                        }`}
                      >
                        {wristSoloMove ? '仅调手腕' : '带动整手'}
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <input
                        type="number"
                        min={0}
                        max={1000}
                        value={Math.round(arm.wrist.x)}
                        onChange={(e) =>
                          moveHandPoint(
                            'wrist',
                            { x: Number(e.target.value) || arm.wrist.x, y: arm.wrist.y },
                            { deltaOnly: wristSoloMove || !rigidHandMove }
                          )
                        }
                        className="w-full rounded-md border border-slate-200 px-2 py-1 font-mono text-xs tabular-nums focus:border-blue-500 focus:outline-none"
                      />
                      <input
                        type="number"
                        min={0}
                        max={1000}
                        value={Math.round(arm.wrist.y)}
                        onChange={(e) =>
                          moveHandPoint(
                            'wrist',
                            { x: arm.wrist.x, y: Number(e.target.value) || arm.wrist.y },
                            { deltaOnly: wristSoloMove || !rigidHandMove }
                          )
                        }
                        className="w-full rounded-md border border-slate-200 px-2 py-1 font-mono text-xs tabular-nums focus:border-blue-500 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <button
                      type="button"
                      onClick={() => setSelectedPoint('palmCenter')}
                      className={`text-left text-[11px] font-medium cursor-pointer ${
                        selectedPoint === 'palmCenter' ? 'text-blue-600' : 'text-slate-600'
                      }`}
                    >
                      Palm Center 掌心 (X, Y)
                    </button>
                    <div className="grid grid-cols-2 gap-1.5">
                      <input
                        type="number"
                        min={0}
                        max={1000}
                        value={Math.round(palmCenter.x)}
                        onChange={(e) =>
                          moveHandPoint(
                            'palmCenter',
                            { x: Number(e.target.value) || palmCenter.x, y: palmCenter.y },
                            { deltaOnly: !rigidHandMove }
                          )
                        }
                        className="w-full rounded-md border border-slate-200 px-2 py-1 font-mono text-xs tabular-nums focus:border-blue-500 focus:outline-none"
                      />
                      <input
                        type="number"
                        min={0}
                        max={1000}
                        value={Math.round(palmCenter.y)}
                        onChange={(e) =>
                          moveHandPoint(
                            'palmCenter',
                            { x: palmCenter.x, y: Number(e.target.value) || palmCenter.y },
                            { deltaOnly: !rigidHandMove }
                          )
                        }
                        className="w-full rounded-md border border-slate-200 px-2 py-1 font-mono text-xs tabular-nums focus:border-blue-500 focus:outline-none"
                      />
                    </div>
                  </div>
                </div>
              </section>

              {/* Section 2.5: Finger Count & Digit Enable */}
              <section className="p-3.5 sm:p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-semibold text-slate-900">
                      手指数量与独立指位 · Finger Count ({activeFingerCount} 指)
                    </h3>
                    <p className="text-[10px] text-slate-500">
                      适配动物爪/卡通手/连指手套（0–5 指可单独增删）
                    </p>
                  </div>
                  <div className="inline-flex rounded-md border border-slate-200 bg-slate-100 p-0.5">
                    {[0, 1, 2, 3, 4, 5].map((cnt) => (
                      <button
                        key={`fcnt-${cnt}`}
                        type="button"
                        onClick={() => handleSetFingerCount(cnt)}
                        className={`min-w-[26px] rounded px-1.5 py-0.5 text-[11px] font-mono font-semibold tabular-nums transition-colors cursor-pointer ${
                          activeFingerCount === cnt
                            ? 'bg-blue-600 text-white shadow-xs'
                            : 'text-slate-600 hover:bg-white hover:text-slate-900'
                        }`}
                      >
                        {cnt}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="grid grid-cols-5 gap-1.5">
                  {FINGER_META.map((fMeta) => {
                    const enabled = enabledFingersMap[fMeta.id];
                    return (
                      <button
                        key={`digit-toggle-${fMeta.id}`}
                        type="button"
                        onClick={() => handleToggleDigit(fMeta.id)}
                        className={`inline-flex items-center justify-center gap-1 rounded-md border px-1.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                          enabled
                            ? 'border-slate-300 bg-white text-slate-900 shadow-xs'
                            : 'border-slate-200 bg-slate-50 text-slate-400 line-through'
                        }`}
                      >
                        <span
                          className="h-2 w-2 shrink-0 rounded-full"
                          style={{ backgroundColor: enabled ? fMeta.color : '#cbd5e1' }}
                        />
                        {fMeta.zhLabel}
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* Section 3: Pose Presets & Finger Curls */}
              <section className="p-3.5 sm:p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-slate-900">
                    手势预设与手指弯曲度 · Pose &amp; Finger Curls
                  </h3>
                  <span className="font-mono text-[11px] text-slate-500">{arm.poseClass}</span>
                </div>

                <div className="grid grid-cols-3 gap-1.5">
                  {POSE_OPTIONS.map((p) => {
                    const active = arm.poseClass === p.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => handleApplyPosePreset(p.id)}
                        className={`rounded-md px-2 py-1.5 text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                          active
                            ? 'bg-blue-600 text-white'
                            : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {p.zh} · {p.label}
                      </button>
                    );
                  })}
                </div>

                <div className="space-y-2 pt-1 text-xs">
                  {enabledFingerMeta.length === 0 ? (
                    <p className="rounded-md bg-slate-50 px-2.5 py-2 text-[11px] text-slate-500">
                      当前为 0 指模式，如需独立指爪动作请在上方选择 1–5 指。
                    </p>
                  ) : (
                    enabledFingerMeta.map((fMeta) => {
                      const val = curls[fMeta.id];
                      return (
                        <div key={fMeta.id} className="grid grid-cols-12 items-center gap-2">
                          <div className="col-span-4 flex items-center gap-1.5">
                            <span
                              className="h-2 w-2 shrink-0 rounded-full"
                              style={{ backgroundColor: fMeta.color }}
                            />
                            <span className="truncate text-[11px] text-slate-700">
                              {fMeta.zhLabel} {fMeta.label}
                            </span>
                          </div>
                          <input
                            aria-label={`${fMeta.label} curl`}
                            type="range"
                            min={0}
                            max={1}
                            step={0.02}
                            value={val}
                            onChange={(e) =>
                              handleFingerCurlChange(fMeta.id, Number(e.target.value))
                            }
                            className="col-span-6 h-1.5 w-full cursor-pointer"
                          />
                          <span className="col-span-2 text-right font-mono text-[11px] tabular-nums text-slate-600">
                            {Math.round(val * 100)}%
                          </span>
                        </div>
                      );
                    })
                  )}
                </div>

                {/* Per-Joint 2D Planar FK Sliders (MCP θ1, PIP θ2, DIP θ3) */}
                <div className="mt-3 space-y-2.5 border-t border-slate-100 pt-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4 className="text-[11px] font-semibold text-slate-900">
                        单关节平面旋转 · Joint FK (MCP θ₁ → PIP θ₂ → DIP θ₃)
                      </h4>
                      <p className="text-[10px] text-slate-500">
                        四指向拇指侧弯曲 · 拇指向掌心侧弯曲（自动判定：{thumbSideSign > 0 ? '正侧 +1' : '反侧 -1'}）
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleResetJointAngles}
                      className="rounded border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      归零姿态 0°
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setJointAngleFilter('all')}
                      className={`rounded px-2 py-0.5 text-[10px] font-medium cursor-pointer ${
                        jointAngleFilter === 'all'
                          ? 'bg-slate-900 text-white'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      全部 ({activeFingerCount})
                    </button>
                    {enabledFingerMeta.map((fMeta) => (
                      <button
                        key={`jtab-${fMeta.id}`}
                        type="button"
                        onClick={() => setJointAngleFilter(fMeta.id)}
                        className={`rounded px-2 py-0.5 text-[10px] font-medium cursor-pointer ${
                          jointAngleFilter === fMeta.id
                            ? 'bg-slate-900 text-white'
                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                        }`}
                      >
                        {fMeta.zhLabel}
                      </button>
                    ))}
                  </div>

                  <div className="vf-scroll max-h-56 space-y-2 overflow-y-auto pr-1">
                    {enabledFingerMeta.length === 0 && (
                      <p className="rounded-md bg-slate-50 px-2.5 py-2 text-[11px] text-slate-500">
                        当前为 0 指模式，没有可调的指关节；如需关节旋转请在上方选择 1–5 指。
                      </p>
                    )}
                    {enabledFingerMeta.filter(
                      (fMeta) => jointAngleFilter === 'all' || jointAngleFilter === fMeta.id
                    ).map((fMeta) => {
                      const ang = fingerJointAngles[fMeta.id];
                      const jointAxes: Array<{ key: keyof FingerJointAnglesDeg; label: string }> = [
                        { key: 'mcp', label: 'MCP θ₁' },
                        { key: 'pip', label: 'PIP θ₂' },
                        { key: 'dip', label: 'DIP θ₃' },
                      ];
                      return (
                        <div
                          key={`jctrl-${fMeta.id}`}
                          className="rounded-lg border border-slate-100 bg-slate-50/70 p-2 space-y-1.5"
                        >
                          <div className="flex items-center justify-between text-[11px] font-medium text-slate-800">
                            <span className="inline-flex items-center gap-1.5">
                              <span
                                className="h-2 w-2 rounded-full"
                                style={{ backgroundColor: fMeta.color }}
                              />
                              {fMeta.zhLabel} · {fMeta.label}
                            </span>
                            <span className="text-[10px] text-slate-500">
                              {fMeta.id === 'thumb' ? '向掌心弯' : '向拇指侧弯'}
                            </span>
                          </div>
                          {jointAxes.map((ax) => {
                            const deg = Math.round(ang[ax.key]);
                            return (
                              <div key={ax.key} className="grid grid-cols-12 items-center gap-2">
                                <span className="col-span-3 font-mono text-[10px] text-slate-600">
                                  {ax.label}
                                </span>
                                <input
                                  aria-label={`${fMeta.label} ${ax.key} rotation`}
                                  type="range"
                                  min={-60}
                                  max={90}
                                  step={1}
                                  value={deg}
                                  onChange={(e) =>
                                    handleJointAngleChange(
                                      fMeta.id,
                                      ax.key,
                                      Number(e.target.value)
                                    )
                                  }
                                  className="col-span-7 h-1.5 w-full cursor-pointer"
                                />
                                <span className="col-span-2 text-right font-mono text-[10px] tabular-nums text-slate-700">
                                  {deg > 0 ? `+${deg}` : deg}°
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </section>

              {/* Section 4: 21-Point Keypoint Table */}
              <section className="p-3.5 sm:p-4 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold text-slate-900">
                    21 关键点坐标列表 · Keypoints
                  </h3>
                  <div className="flex flex-wrap items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setFingerFilter('all')}
                      className={`rounded px-2 py-0.5 text-[11px] font-medium cursor-pointer ${
                        fingerFilter === 'all'
                          ? 'bg-slate-900 text-white'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      All
                    </button>
                    {enabledFingerMeta.map((fMeta) => (
                      <button
                        key={fMeta.id}
                        type="button"
                        onClick={() => {
                          setFingerFilter(fMeta.id);
                          setSelectedPoint(fMeta.keys[3]);
                        }}
                        className={`rounded px-2 py-0.5 text-[11px] font-medium cursor-pointer ${
                          fingerFilter === fMeta.id
                            ? 'bg-slate-900 text-white'
                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                        }`}
                      >
                        {fMeta.zhLabel}
                      </button>
                    ))}
                    {fingerFilter !== 'all' && (
                      <button
                        type="button"
                        onClick={() => handleStartPlaceFinger(fingerFilter)}
                        title={`两点快速定${FINGER_META.find((f) => f.id === fingerFilter)?.zhLabel} (指根 -> 指尖)`}
                        className="inline-flex items-center gap-1 rounded bg-amber-500/15 border border-amber-400/50 px-2 py-0.5 text-[11px] font-semibold text-amber-700 hover:bg-amber-500/25 cursor-pointer ml-1"
                      >
                        <MousePointerClick className="h-3 w-3" />
                        两点定{FINGER_META.find((f) => f.id === fingerFilter)?.zhLabel}
                      </button>
                    )}
                  </div>
                </div>

                <div className="vf-scroll max-h-64 lg:max-h-56 overflow-y-auto rounded-lg border border-slate-200 divide-y divide-slate-100">
                  {keypointRows.map((kpId) => {
                    const pt = getPointValue(kpId);
                    const isSel = selectedPoint === kpId;
                    return (
                      <div
                        key={kpId}
                        onClick={() => setSelectedPoint(kpId)}
                        aria-current={isSel || undefined}
                        title={`${JOINT_LABELS[kpId]}（点击选中，拖拽或方向键微调）`}
                        className={`grid grid-cols-12 items-center gap-2 px-2.5 py-2.5 lg:py-1.5 text-xs cursor-pointer transition-colors ${
                          isSel ? 'bg-blue-50/80' : 'hover:bg-slate-50'
                        }`}
                      >
                        <span
                          className={`col-span-6 truncate text-[11px] ${
                            isSel ? 'font-semibold text-blue-700' : 'text-slate-700'
                          }`}
                        >
                          {JOINT_LABELS[kpId]}
                        </span>
                        <div className="col-span-3">
                          <input
                            type="number"
                            min={0}
                            max={1000}
                            value={Math.round(pt.x)}
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedPoint(kpId);
                            }}
                            onChange={(e) =>
                              moveHandPoint(
                                kpId,
                                { x: Number(e.target.value) || pt.x, y: pt.y },
                                { deltaOnly: true }
                              )
                            }
                            className="w-full rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[11px] tabular-nums focus:border-blue-500 focus:outline-none"
                          />
                        </div>
                        <div className="col-span-3">
                          <input
                            type="number"
                            min={0}
                            max={1000}
                            value={Math.round(pt.y)}
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedPoint(kpId);
                            }}
                            onChange={(e) =>
                              moveHandPoint(
                                kpId,
                                { x: pt.x, y: Number(e.target.value) || pt.y },
                                { deltaOnly: true }
                              )
                            }
                            className="w-full rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[11px] tabular-nums focus:border-blue-500 focus:outline-none"
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
