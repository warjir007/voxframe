import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  Eye,
  EyeOff,
  Film,
  Hand,
  HelpCircle,
  Pause,
  Play,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  buildCharacterDefaultAnimations,
  sampleRigAnimationClip,
  type BodySegRigCache,
} from '../lib/bodyRigEngine';
import {
  renderLipSyncFrame,
  type ArmGestureRig,
} from '../lib/lipSyncRenderer';
import {
  buildExternalAiMotionPrompt,
  MOTION_PROMPT_QUICK_IDEAS,
  parseExternalMotionClipJson,
  VALID_ANIMATION_CATEGORIES,
  VALID_HAND_POSES,
} from '../lib/motionChoreographyPrompt';
import type {
  BackdropMode,
  BodyRigState,
  DentalArchConfig,
  FaceLandmarks,
  HandPoseClass,
  MouthExpressiveConfig,
  MouthStyle,
  RigAnimationArmKeyframe,
  RigAnimationCategory,
  RigAnimationClip,
  RigAnimationKeyframe,
  SubjectType,
} from '../types';

const CANVAS_SIZE = 1000;

const HAND_POSE_LABELS: Record<HandPoseClass, string> = {
  neutral: '自然放松',
  'open-palm': '张开手掌',
  fist: '握拳',
  victory: '比耶 / 剪刀手 ✌️',
  'thumbs-up': '竖大拇指点赞 👍',
  ok: '比 OK 手势 👌',
  rock: '摇滚手势 🤘',
  gun: '比枪手势',
  spread: '五指大幅张开',
  pointing: '食指指向 ☝️',
  counting: '手指比数',
  'palm-up': '掌心向上托举',
  waving: '挥手致意 👋',
  'chin-touch': '托腮思考 🤔',
  pinch: '指尖轻捏',
};

const CATEGORY_LABELS: Record<RigAnimationCategory, string> = {
  idle: '待机呼吸',
  greeting: '打招呼 / 礼仪',
  action: '日常动作',
  emotion: '情绪表达',
  dance: '律动 / 舞蹈',
  combat: '帅气 / 战斗',
  custom: '自定义',
};

export interface MotionChoreographyStudioModalProps {
  isOpen: boolean;
  onClose: () => void;
  bodyRig: BodyRigState | null;
  bodySegCache: BodySegRigCache | null;
  sourceCanvas?: HTMLCanvasElement | null;
  sourcePixels?: Uint8ClampedArray;
  eyelidColorLeft?: string;
  eyelidColorRight?: string;
  skinLuminance?: number;
  armRig?: ArmGestureRig;
  landmarks: FaceLandmarks;
  mouthStyle: MouthStyle;
  dentalConfig?: DentalArchConfig | null;
  mouthExpressiveConfig?: MouthExpressiveConfig | null;
  avatarScale?: number;
  avatarOffsetY?: number;
  backdropMode?: BackdropMode;
  speciesOrLabel?: string;
  subjectType?: SubjectType;
  animations: RigAnimationClip[];
  activeAnimationId: string | null;
  onUpdateAnimations: (nextClips: RigAnimationClip[]) => void;
  onSelectActiveAnimation: (clipId: string | null) => void;
  modalBorderTransparency?: number;
}

type StudioTab = 'ai-prompt' | 'inspector' | 'library';
type DragWristSide = 'none' | 'left' | 'right';

function cloneClip(clip: RigAnimationClip): RigAnimationClip {
  return JSON.parse(JSON.stringify(clip)) as RigAnimationClip;
}

function createEmptyKeyframe(t: number): RigAnimationKeyframe {
  return {
    t: Math.round(Math.max(0, Math.min(1, t)) * 100) / 100,
    spine: { leanX: 0, leanY: 0, tiltDeg: 0, scale: 1.0 },
    head: { yaw: 0, pitch: 0, rollDeg: 0 },
    leftArm: {
      wristOffset: { x: 0, y: 0 },
      shoulderLift: 0,
      wristWaveDeg: 0,
      poseClass: 'neutral',
      zLayer: 'front-of-torso',
    },
    rightArm: {
      wristOffset: { x: 0, y: 0 },
      shoulderLift: 0,
      wristWaveDeg: 0,
      poseClass: 'neutral',
      zLayer: 'front-of-torso',
    },
    browLift: 0,
    bodyMotionPulse: 1.0,
  };
}

function createSampledKeyframeAt(clip: RigAnimationClip, t: number): RigAnimationKeyframe {
  const clampedT = Math.round(Math.max(0, Math.min(1, t)) * 100) / 100;
  const evalState = sampleRigAnimationClip(clip, clampedT * Math.max(0.1, clip.durationSec), 1.0);
  return {
    t: clampedT,
    spine: {
      leanX: Math.round(evalState.spineLeanX * 10) / 10,
      leanY: Math.round(evalState.spineLeanY * 10) / 10,
      tiltDeg: Math.round(((evalState.spineTiltRad * 180) / Math.PI) * 10) / 10,
      scale: Math.round(evalState.spineScale * 100) / 100,
    },
    head: {
      yaw: Math.round(evalState.headYaw * 100) / 100,
      pitch: Math.round(evalState.headPitch * 100) / 100,
      rollDeg: Math.round(((evalState.headRollRad * 180) / Math.PI) * 10) / 10,
    },
    leftArm: {
      wristOffset: {
        x: Math.round(evalState.leftWristOffsetX * 10) / 10,
        y: Math.round(evalState.leftWristOffsetY * 10) / 10,
      },
      ...(evalState.leftWristPos ? { wristPos: { ...evalState.leftWristPos } } : {}),
      shoulderLift: Math.round(evalState.leftShoulderLift * 10) / 10,
      wristWaveDeg: Math.round(((evalState.leftWristWaveRad * 180) / Math.PI) * 10) / 10,
      poseClass: evalState.leftPose ?? 'neutral',
      zLayer: evalState.leftZLayer ?? 'front-of-torso',
    },
    rightArm: {
      wristOffset: {
        x: Math.round(evalState.rightWristOffsetX * 10) / 10,
        y: Math.round(evalState.rightWristOffsetY * 10) / 10,
      },
      ...(evalState.rightWristPos ? { wristPos: { ...evalState.rightWristPos } } : {}),
      shoulderLift: Math.round(evalState.rightShoulderLift * 10) / 10,
      wristWaveDeg: Math.round(((evalState.rightWristWaveRad * 180) / Math.PI) * 10) / 10,
      poseClass: evalState.rightPose ?? 'neutral',
      zLayer: evalState.rightZLayer ?? 'front-of-torso',
    },
    browLift: Math.round(evalState.browLift * 100) / 100,
    bodyMotionPulse: Math.round(evalState.bodyMotionPulse * 100) / 100,
  };
}

interface CompactSliderProps {
  label: string;
  hint?: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit?: string;
  onChange: (val: number) => void;
}

const CompactSlider: React.FC<CompactSliderProps> = ({
  label,
  hint,
  value,
  min,
  max,
  step,
  unit = '',
  onChange,
}) => {
  const display =
    step < 0.1
      ? value.toFixed(2)
      : step < 1
        ? value.toFixed(1)
        : String(Math.round(value));
  return (
    <label className="flex flex-col gap-1.5 py-0.5">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="font-medium text-slate-700">{label}</span>
        <span className="font-mono text-[11px] tabular-nums text-slate-500">
          {display}
          {unit}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="h-2.5 sm:h-1.5 w-full cursor-pointer accent-blue-600 touch-pan-y"
      />
      {hint && <span className="text-[10px] text-slate-400">{hint}</span>}
    </label>
  );
};

export const MotionChoreographyStudioModal: React.FC<MotionChoreographyStudioModalProps> = ({
  isOpen,
  onClose,
  bodyRig,
  bodySegCache,
  sourceCanvas,
  sourcePixels,
  eyelidColorLeft = '#e5c2ad',
  eyelidColorRight = '#e5c2ad',
  skinLuminance = 0.65,
  armRig,
  landmarks,
  mouthStyle,
  dentalConfig = null,
  mouthExpressiveConfig = null,
  avatarScale = 1.0,
  avatarOffsetY = 0,
  backdropMode = 'ambient-blur',
  speciesOrLabel = 'Character',
  subjectType,
  animations,
  activeAnimationId,
  onUpdateAnimations,
  onSelectActiveAnimation,
  modalBorderTransparency,
}) => {
  const [draftClips, setDraftClips] = useState<RigAnimationClip[]>(() =>
    animations.map(cloneClip)
  );
  const [selectedClipId, setSelectedClipId] = useState<string>(() => {
    if (activeAnimationId && animations.some((c) => c.id === activeAnimationId)) {
      return activeAnimationId;
    }
    return animations[0]?.id ?? '';
  });
  const [selectedKfIdx, setSelectedKfIdx] = useState<number>(0);
  const [activeTab, setActiveTab] = useState<StudioTab>('ai-prompt');

  // Playback state — clean character view by default (guides off) so beginners aren't confused by skeleton lines
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [playbackSpeed, setPlaybackSpeed] = useState<number>(1.0);
  const [playheadSec, setPlayheadSec] = useState<number>(0);
  const [showBones, setShowBones] = useState<boolean>(false);
  const [showGuideLegend, setShowGuideLegend] = useState<boolean>(false);
  const [dragWristSide, setDragWristSide] = useState<DragWristSide>('none');

  // External AI Prompt & JSON Paste state
  const [userSentence, setUserSentence] = useState<string>(
    MOTION_PROMPT_QUICK_IDEAS[0].sentence
  );
  const [promptMode, setPromptMode] = useState<'new-clip' | 'refine-clip'>('new-clip');
  const [promptTargetDuration, setPromptTargetDuration] = useState<string>('auto');
  const [promptTargetLoop, setPromptTargetLoop] = useState<'auto' | 'true' | 'false'>('auto');
  const [showRawPrompt, setShowRawPrompt] = useState<boolean>(false);
  const [copiedPrompt, setCopiedPrompt] = useState<boolean>(false);
  const [copiedClipJson, setCopiedClipJson] = useState<boolean>(false);
  const [pasteJsonText, setPasteJsonText] = useState<string>('');
  const [parseFeedback, setParseFeedback] = useState<{
    kind: 'success' | 'error';
    message: string;
    warnings?: string[];
  } | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const jsonFileInputRef = useRef<HTMLInputElement | null>(null);
  const playheadRef = useRef<number>(0);
  const isPlayingRef = useRef<boolean>(isPlaying);
  const playbackSpeedRef = useRef<number>(playbackSpeed);
  const isPointerDraggingCanvasRef = useRef<boolean>(false);

  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

  useEffect(() => {
    playbackSpeedRef.current = playbackSpeed;
  }, [playbackSpeed]);

  // Sync draft state when modal opens
  useEffect(() => {
    if (!isOpen) return;
    const copied = animations.map(cloneClip);
    setDraftClips(copied);
    const initialId =
      activeAnimationId && copied.some((c) => c.id === activeAnimationId)
        ? activeAnimationId
        : copied[0]?.id ?? '';
    setSelectedClipId(initialId);
    setSelectedKfIdx(0);
    playheadRef.current = 0;
    setPlayheadSec(0);
    setParseFeedback(null);
    setDragWristSide('none');
  }, [isOpen, animations, activeAnimationId]);

  const currentClip = useMemo(() => {
    return draftClips.find((c) => c.id === selectedClipId) ?? draftClips[0] ?? null;
  }, [draftClips, selectedClipId]);

  const safeKfIdx = useMemo(() => {
    if (!currentClip || currentClip.keyframes.length === 0) return 0;
    return Math.max(0, Math.min(selectedKfIdx, currentClip.keyframes.length - 1));
  }, [currentClip, selectedKfIdx]);

  const currentKf = useMemo(() => {
    if (!currentClip || currentClip.keyframes.length === 0) return null;
    return currentClip.keyframes[safeKfIdx] ?? currentClip.keyframes[0];
  }, [currentClip, safeKfIdx]);

  const generatedPrompt = useMemo(() => {
    const parsedDur =
      promptTargetDuration === 'auto' ? undefined : Number(promptTargetDuration);
    const parsedLoop =
      promptTargetLoop === 'auto' ? undefined : promptTargetLoop === 'true';
    return buildExternalAiMotionPrompt({
      bodyRig,
      speciesOrLabel,
      subjectType,
      mouthStyle,
      mouthPerspective: landmarks.mouthPerspective ?? null,
      userDescription: userSentence,
      mode: promptMode,
      currentClip: promptMode === 'refine-clip' ? currentClip : null,
      targetDurationSec: parsedDur,
      targetLoop: parsedLoop,
    });
  }, [
    bodyRig,
    speciesOrLabel,
    subjectType,
    mouthStyle,
    landmarks.mouthPerspective,
    userSentence,
    promptMode,
    currentClip,
    promptTargetDuration,
    promptTargetLoop,
  ]);

  const drawFrameAt = useCallback(
    (timeSec: number) => {
      const canvas = canvasRef.current;
      if (!canvas || !sourceCanvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const evaluatedAnim = currentClip
        ? sampleRigAnimationClip(currentClip, timeSec, 1.0)
        : null;

      renderLipSyncFrame({
        ctx,
        sourceCanvas,
        sourcePixels,
        width: CANVAS_SIZE,
        height: CANVAS_SIZE,
        landmarks,
        mouthStyle,
        openness: 0,
        spread: 0,
        roundness: 0,
        timeSec,
        isLive: false,
        eyelidColorLeft,
        eyelidColorRight,
        skinLuminance,
        armRig,
        expression: 'neutral',
        avatarScale,
        avatarOffsetY,
        backdropMode,
        dentalConfig,
        mouthExpressiveConfig,
        bodyRig,
        bodySegCache,
        evaluatedAnimation: evaluatedAnim,
        showBodySkeletonOverlay: showBones,
        mouseTargetPx: null,
        editingAnchors: false,
      });
    },
    [
      sourceCanvas,
      sourcePixels,
      currentClip,
      landmarks,
      mouthStyle,
      eyelidColorLeft,
      eyelidColorRight,
      skinLuminance,
      armRig,
      avatarScale,
      avatarOffsetY,
      backdropMode,
      dentalConfig,
      mouthExpressiveConfig,
      bodyRig,
      bodySegCache,
      showBones,
    ]
  );

  useEffect(() => {
    if (!isOpen) return;
    drawFrameAt(playheadRef.current);
    if (!isPlaying || !currentClip) return;

    let rafId = 0;
    let lastTs = performance.now();
    const dur = Math.max(0.2, currentClip.durationSec);

    const tick = (now: number) => {
      const dt = Math.min(0.1, Math.max(0, (now - lastTs) / 1000));
      lastTs = now;
      let next = playheadRef.current + dt * playbackSpeedRef.current;
      if (next >= dur) {
        if (currentClip.loop) {
          next = next % dur;
        } else {
          next = dur;
          playheadRef.current = next;
          setPlayheadSec(next);
          drawFrameAt(next);
          setIsPlaying(false);
          return;
        }
      }
      playheadRef.current = next;
      setPlayheadSec(next);
      drawFrameAt(next);
      if (isPlayingRef.current) {
        rafId = requestAnimationFrame(tick);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isOpen, isPlaying, currentClip, drawFrameAt]);

  useEffect(() => {
    if (!isOpen || isPlaying) return;
    drawFrameAt(playheadRef.current);
  }, [isOpen, isPlaying, drawFrameAt]);

  const commitDraftClips = useCallback(
    (nextClips: RigAnimationClip[]) => {
      setDraftClips(nextClips);
      onUpdateAnimations(nextClips);
    },
    [onUpdateAnimations]
  );

  const updateCurrentClip = useCallback(
    (updater: (clip: RigAnimationClip) => RigAnimationClip) => {
      if (!currentClip) return;
      const nextClips = draftClips.map((c) =>
        c.id === currentClip.id ? updater(c) : c
      );
      commitDraftClips(nextClips);
    },
    [currentClip, draftClips, commitDraftClips]
  );

  const updateCurrentKeyframe = useCallback(
    (updater: (kf: RigAnimationKeyframe) => RigAnimationKeyframe) => {
      updateCurrentClip((clip) => {
        const nextKfs = clip.keyframes.map((k, idx) =>
          idx === safeKfIdx ? updater(k) : k
        );
        nextKfs.sort((a, b) => a.t - b.t);
        return { ...clip, keyframes: nextKfs };
      });
    },
    [updateCurrentClip, safeKfIdx]
  );

  const jumpToKeyframe = useCallback(
    (idx: number) => {
      if (!currentClip || !currentClip.keyframes[idx]) return;
      setIsPlaying(false);
      setSelectedKfIdx(idx);
      const tSec = currentClip.keyframes[idx].t * currentClip.durationSec;
      playheadRef.current = tSec;
      setPlayheadSec(tSec);
    },
    [currentClip]
  );

  const handleScrubSec = useCallback(
    (sec: number) => {
      if (!currentClip) return;
      const clamped = Math.max(0, Math.min(currentClip.durationSec, sec));
      setIsPlaying(false);
      playheadRef.current = clamped;
      setPlayheadSec(clamped);
    },
    [currentClip]
  );

  const handleInsertKeyframeAtPlayhead = useCallback(() => {
    if (!currentClip) return;
    const dur = Math.max(0.1, currentClip.durationSec);
    const normT = Math.round(Math.max(0, Math.min(1, playheadRef.current / dur)) * 100) / 100;
    const sampled = createSampledKeyframeAt(currentClip, normT);
    const nextKfs = [...currentClip.keyframes, sampled].sort((a, b) => a.t - b.t);
    const newIdx = nextKfs.findIndex((k) => k === sampled);
    updateCurrentClip((c) => ({ ...c, keyframes: nextKfs }));
    setSelectedKfIdx(Math.max(0, newIdx));
    setIsPlaying(false);
    setActiveTab('inspector');
  }, [currentClip, updateCurrentClip]);

  const handleDuplicateKeyframe = useCallback(() => {
    if (!currentClip || !currentKf) return;
    const copy: RigAnimationKeyframe = JSON.parse(JSON.stringify(currentKf));
    copy.t = Math.min(1, Math.round((currentKf.t + 0.08) * 100) / 100);
    const nextKfs = [...currentClip.keyframes, copy].sort((a, b) => a.t - b.t);
    const newIdx = nextKfs.findIndex((k) => k === copy);
    updateCurrentClip((c) => ({ ...c, keyframes: nextKfs }));
    setSelectedKfIdx(Math.max(0, newIdx));
  }, [currentClip, currentKf, updateCurrentClip]);

  const handleDeleteKeyframe = useCallback(() => {
    if (!currentClip || currentClip.keyframes.length <= 2) return;
    const nextKfs = currentClip.keyframes.filter((_, idx) => idx !== safeKfIdx);
    updateCurrentClip((c) => ({ ...c, keyframes: nextKfs }));
    setSelectedKfIdx(Math.max(0, safeKfIdx - 1));
  }, [currentClip, safeKfIdx, updateCurrentClip]);

  const handleCreateNewClip = useCallback(() => {
    const newId = `custom-motion-${Date.now()}`;
    const newClip: RigAnimationClip = {
      id: newId,
      name: `新编排动作 ${draftClips.length + 1}`,
      category: 'custom',
      description: '从 0 到 1 自动补间的自定义动作片段。',
      durationSec: 2.6,
      loop: false,
      keyframes: [
        createEmptyKeyframe(0.0),
        {
          ...createEmptyKeyframe(0.45),
          spine: { leanX: 2, leanY: -3, tiltDeg: 1.5, scale: 1.02 },
          head: { yaw: 0, pitch: -0.05, rollDeg: 2.5 },
          rightArm: {
            wristOffset: { x: 25, y: -90 },
            shoulderLift: 5,
            wristWaveDeg: 12,
            poseClass: 'waving',
            zLayer: 'front-of-torso',
          },
          browLift: 0.35,
        },
        createEmptyKeyframe(1.0),
      ],
    };
    const next = [...draftClips, newClip];
    commitDraftClips(next);
    setSelectedClipId(newId);
    setSelectedKfIdx(1);
    playheadRef.current = newClip.durationSec * 0.45;
    setPlayheadSec(newClip.durationSec * 0.45);
    setIsPlaying(false);
    setActiveTab('inspector');
  }, [draftClips, commitDraftClips]);

  const handleCopyPrompt = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(generatedPrompt);
      setCopiedPrompt(true);
      setTimeout(() => setCopiedPrompt(false), 1800);
    } catch {
      setCopiedPrompt(false);
    }
  }, [generatedPrompt]);

  const handleParseAndImportJson = useCallback(() => {
    const res = parseExternalMotionClipJson(pasteJsonText);
    if (!res.ok) {
      setParseFeedback({ kind: 'error', message: res.error });
      return;
    }

    const incomingAll = [res.clip, ...res.additionalClips];
    const nextClips = [...draftClips];
    const importedIds: string[] = [];

    for (const incoming of incomingAll) {
      let targetId = incoming.id;
      const existingIdx = nextClips.findIndex((c) => c.id === targetId);
      if (existingIdx >= 0) {
        if (promptMode === 'refine-clip' && currentClip && currentClip.id === targetId) {
          nextClips[existingIdx] = incoming;
        } else {
          targetId = `${incoming.id}-${Date.now().toString().slice(-4)}`;
          nextClips.push({ ...incoming, id: targetId });
        }
      } else {
        nextClips.push(incoming);
      }
      importedIds.push(targetId);
    }

    commitDraftClips(nextClips);
    const primaryId = importedIds[0];
    setSelectedClipId(primaryId);
    setSelectedKfIdx(0);
    playheadRef.current = 0;
    setPlayheadSec(0);
    setIsPlaying(true);
    setParseFeedback({
      kind: 'success',
      message:
        incomingAll.length > 1
          ? `已导入 ${incomingAll.length} 段动作并开始播放预览：${incomingAll.map((c) => c.name).join('、')}`
          : `已成功导入「${res.clip.name}」（共 ${res.clip.keyframes.length} 个姿势点，时长 ${res.clip.durationSec.toFixed(1)} 秒），正在上方/左侧播放预览。`,
      warnings: res.warnings.length > 0 ? res.warnings : undefined,
    });
  }, [pasteJsonText, draftClips, promptMode, currentClip, commitDraftClips]);

  const handleUploadJsonFile = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setPasteJsonText(reader.result);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  }, []);

  const handleCanvasPointer = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (dragWristSide === 'none' || !bodyRig || !currentClip || !currentKf) return;
      const canvas = canvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const cx = Math.max(0, Math.min(1000, ((e.clientX - rect.left) / rect.width) * 1000));
      const cy = Math.max(0, Math.min(1000, ((e.clientY - rect.top) / rect.height) * 1000));

      const restWrist =
        dragWristSide === 'left'
          ? bodyRig.anchors.leftArm.wrist
          : bodyRig.anchors.rightArm.wrist;

      const offsetX = Math.round(cx - restWrist.x);
      const offsetY = Math.round(cy - restWrist.y);

      setIsPlaying(false);
      playheadRef.current = currentKf.t * currentClip.durationSec;
      setPlayheadSec(playheadRef.current);

      updateCurrentKeyframe((kf) => {
        const key = dragWristSide === 'left' ? 'leftArm' : 'rightArm';
        const prevArm: RigAnimationArmKeyframe = kf[key] ?? {};
        return {
          ...kf,
          [key]: {
            ...prevArm,
            wristPos: undefined,
            wristOffset: { x: offsetX, y: offsetY },
          },
        };
      });
    },
    [dragWristSide, bodyRig, currentClip, currentKf, updateCurrentKeyframe]
  );

  const handleApplyAndPlayOnStage = useCallback(() => {
    if (!currentClip) return;
    onUpdateAnimations(draftClips);
    onSelectActiveAnimation(currentClip.id);
    onClose();
  }, [currentClip, draftClips, onUpdateAnimations, onSelectActiveAnimation, onClose]);

  const handleExportClipJson = useCallback(() => {
    if (!currentClip) return;
    const json = JSON.stringify(currentClip, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${currentClip.id}.motion.json`;
    a.click();
    URL.revokeObjectURL(url);
  }, [currentClip]);

  const handleCopyClipJson = useCallback(async () => {
    if (!currentClip) return;
    try {
      await navigator.clipboard.writeText(JSON.stringify(currentClip, null, 2));
      setCopiedClipJson(true);
      setTimeout(() => setCopiedClipJson(false), 1600);
    } catch {
      setCopiedClipJson(false);
    }
  }, [currentClip]);

  const handleMirrorArmsOnKeyframe = useCallback(() => {
    updateCurrentKeyframe((kf) => {
      const l = kf.leftArm;
      const r = kf.rightArm;
      const flipArm = (a?: RigAnimationArmKeyframe): RigAnimationArmKeyframe | undefined => {
        if (!a) return undefined;
        return {
          ...a,
          ...(a.wristOffset
            ? { wristOffset: { x: -a.wristOffset.x, y: a.wristOffset.y } }
            : {}),
          wristWaveDeg: typeof a.wristWaveDeg === 'number' ? -a.wristWaveDeg : undefined,
        };
      };
      return {
        ...kf,
        leftArm: flipArm(r),
        rightArm: flipArm(l),
      };
    });
  }, [updateCurrentKeyframe]);

  const handleApplyWholePosePreset = useCallback(
    (preset: 'reset' | 'wave' | 'think' | 'ok' | 'bow' | 'hips') => {
      setIsPlaying(false);
      updateCurrentKeyframe((kf) => {
        if (preset === 'reset') {
          return {
            ...createEmptyKeyframe(kf.t),
          };
        }
        if (preset === 'wave') {
          return {
            ...kf,
            spine: { leanX: 2.5, leanY: -2, tiltDeg: 1.5, scale: 1.015 },
            head: { yaw: -0.05, pitch: 0.04, rollDeg: 4 },
            rightArm: {
              ...kf.rightArm,
              wristPos: undefined,
              wristOffset: { x: 38, y: -96 },
              shoulderLift: 7,
              wristWaveDeg: 14,
              poseClass: 'waving',
              zLayer: 'front-of-torso',
            },
            browLift: 0.45,
          };
        }
        if (preset === 'think') {
          return {
            ...kf,
            spine: { leanX: 4, leanY: -1, tiltDeg: -2, scale: 1.01 },
            head: { yaw: 0.12, pitch: -0.08, rollDeg: -5 },
            rightArm: {
              ...kf.rightArm,
              wristPos: undefined,
              wristOffset: { x: -48, y: -115 },
              shoulderLift: 5,
              wristWaveDeg: 0,
              poseClass: 'chin-touch',
              zLayer: 'front-of-torso',
            },
            browLift: 0.3,
          };
        }
        if (preset === 'ok') {
          return {
            ...kf,
            spine: { leanX: 0, leanY: -3, tiltDeg: 0, scale: 1.025 },
            head: { yaw: 0, pitch: 0.08, rollDeg: 2 },
            rightArm: {
              ...kf.rightArm,
              wristPos: undefined,
              wristOffset: { x: -16, y: -72 },
              shoulderLift: 4,
              wristWaveDeg: 0,
              poseClass: 'ok',
              zLayer: 'front-of-torso',
            },
            leftArm: {
              ...kf.leftArm,
              wristPos: undefined,
              wristOffset: { x: -24, y: -32 },
              shoulderLift: 3,
              wristWaveDeg: -6,
              poseClass: 'open-palm',
              zLayer: 'front-of-torso',
            },
            browLift: 0.55,
          };
        }
        if (preset === 'bow') {
          return {
            ...kf,
            spine: { leanX: 0, leanY: 6.5, tiltDeg: 0, scale: 1.025 },
            head: { yaw: 0, pitch: -0.22, rollDeg: 0 },
            leftArm: {
              ...kf.leftArm,
              wristPos: undefined,
              wristOffset: { x: 30, y: -44 },
              shoulderLift: 2,
              poseClass: 'open-palm',
              zLayer: 'front-of-torso',
            },
            rightArm: {
              ...kf.rightArm,
              wristPos: undefined,
              wristOffset: { x: -30, y: -44 },
              shoulderLift: 2,
              poseClass: 'open-palm',
              zLayer: 'front-of-torso',
            },
            browLift: 0.2,
          };
        }
        // 'hips'
        return {
          ...kf,
          spine: { leanX: -3, leanY: -1, tiltDeg: -2, scale: 1.01 },
          head: { yaw: 0.08, pitch: 0.08, rollDeg: 4.5 },
          leftArm: {
            ...kf.leftArm,
            wristPos: undefined,
            wristOffset: { x: -22, y: -16 },
            shoulderLift: 3,
            poseClass: 'fist',
            zLayer: 'front-of-torso',
          },
          rightArm: {
            ...kf.rightArm,
            wristPos: undefined,
            wristOffset: { x: 22, y: -16 },
            shoulderLift: 3,
            poseClass: 'fist',
            zLayer: 'front-of-torso',
          },
          browLift: 0.35,
        };
      });
    },
    [updateCurrentKeyframe]
  );

  const handleQuickWristSnap = useCallback(
    (side: 'left' | 'right', preset: 'rest' | 'chest' | 'chin' | 'wave' | 'hip') => {
      if (!bodyRig) return;
      const { chestCenter, neck, pelvis, leftArm, rightArm } = bodyRig.anchors;
      const restWrist = side === 'left' ? leftArm.wrist : rightArm.wrist;
      const sideSign = side === 'left' ? -1 : 1;

      let targetX = restWrist.x;
      let targetY = restWrist.y;
      let poseClass: HandPoseClass | undefined;

      if (preset === 'chest') {
        targetX = chestCenter.x + sideSign * 26;
        targetY = chestCenter.y + 8;
        poseClass = 'open-palm';
      } else if (preset === 'chin') {
        targetX = neck.x + sideSign * 14;
        targetY = neck.y - 22;
        poseClass = 'chin-touch';
      } else if (preset === 'wave') {
        targetX = restWrist.x + sideSign * 42;
        targetY = neck.y - 35;
        poseClass = 'waving';
      } else if (preset === 'hip') {
        targetX = pelvis.x + sideSign * 78;
        targetY = pelvis.y - 12;
        poseClass = 'fist';
      } else {
        poseClass = 'neutral';
      }

      setIsPlaying(false);
      updateCurrentKeyframe((kf) => {
        const key = side === 'left' ? 'leftArm' : 'rightArm';
        const prevArm = kf[key] ?? {};
        return {
          ...kf,
          [key]: {
            ...prevArm,
            wristPos: undefined,
            wristOffset: {
              x: Math.round(targetX - restWrist.x),
              y: Math.round(targetY - restWrist.y),
            },
            ...(poseClass ? { poseClass } : {}),
          },
        };
      });
    },
    [bodyRig, updateCurrentKeyframe]
  );

  if (!isOpen) return null;

  const durationSec = Math.max(0.1, currentClip?.durationSec ?? 2.8);
  const playProgress01 = Math.max(0, Math.min(1, playheadSec / durationSec));

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 sm:p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="动作编排调试台"
    >
      {/* Fullscreen on mobile (< sm), crisp modal on tablet/desktop */}
      <div
        className="flex h-[100dvh] sm:h-[92vh] w-full sm:max-w-6xl flex-col overflow-hidden sm:rounded-xl bg-white shadow-2xl"
        style={{
          border: (modalBorderTransparency ?? 0.15) >= 0.95
            ? 'none'
            : `1px solid rgba(255, 255, 255, ${Math.max(0.02, 0.28 * (1 - (modalBorderTransparency ?? 0.15)))})`,
        }}
      >
        {/* Top Bar — Mobile Compact + Desktop Rich */}
        <header className="flex items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3 sm:px-4 py-2.5 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-900 text-white">
              <Film className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h2 className="truncate text-sm font-semibold text-slate-900">
                动作编排工作台
              </h2>
              <p className="hidden sm:block truncate text-[11px] font-mono tabular-nums text-slate-500">
                {speciesOrLabel} · 共 {draftClips.length} 段动作 ·{' '}
                {bodyRig ? '可预览与手动微调' : '请先生成或检测角色'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
            <select
              value={currentClip?.id ?? ''}
              onChange={(e) => {
                setSelectedClipId(e.target.value);
                setSelectedKfIdx(0);
                playheadRef.current = 0;
                setPlayheadSec(0);
              }}
              aria-label="切换动作"
              className="h-8 max-w-[130px] sm:max-w-[200px] rounded-md border border-slate-200 bg-white px-2 text-xs font-medium text-slate-800 focus:border-blue-500 focus:outline-none"
            >
              {draftClips.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.durationSec.toFixed(1)}s)
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={handleCreateNewClip}
              title="新建空白动作"
              className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 sm:px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">新建</span>
            </button>

            <button
              type="button"
              onClick={handleApplyAndPlayOnStage}
              disabled={!currentClip}
              className="hidden sm:inline-flex h-8 items-center gap-1.5 rounded-md bg-blue-600 px-3 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              应用并在主舞台播放
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="关闭"
              className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-500 hover:bg-slate-100 hover:text-slate-800 cursor-pointer shrink-0"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* Responsive Body: single scroll container on mobile (< lg), split two-pane on desktop (lg+) */}
        <div className="flex min-h-0 flex-1 flex-col lg:flex-row overflow-y-auto lg:overflow-hidden divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
          {/* Left / Top Preview Stage + Visual Timeline */}
          <section className="flex w-full lg:w-[45%] flex-col bg-slate-50/70 p-3 sm:p-4 lg:overflow-y-auto shrink-0">
            <div className="space-y-2.5 sm:space-y-3">
              {/* Preview Canvas */}
              <div className="relative mx-auto aspect-square w-full max-w-[230px] sm:max-w-[320px] lg:max-w-[420px] overflow-hidden rounded-lg border border-slate-200 bg-slate-900 shadow-xs">
                <canvas
                  ref={canvasRef}
                  width={CANVAS_SIZE}
                  height={CANVAS_SIZE}
                  onPointerDown={(e) => {
                    if (dragWristSide === 'none') return;
                    isPointerDraggingCanvasRef.current = true;
                    e.currentTarget.setPointerCapture(e.pointerId);
                    handleCanvasPointer(e);
                  }}
                  onPointerMove={(e) => {
                    if (!isPointerDraggingCanvasRef.current) return;
                    handleCanvasPointer(e);
                  }}
                  onPointerUp={(e) => {
                    if (isPointerDraggingCanvasRef.current) {
                      isPointerDraggingCanvasRef.current = false;
                      e.currentTarget.releasePointerCapture(e.pointerId);
                    }
                  }}
                  className={`h-full w-full block touch-none ${
                    dragWristSide !== 'none' ? 'cursor-crosshair' : 'cursor-default'
                  }`}
                />
                {!sourceCanvas && (
                  <div className="absolute inset-0 flex items-center justify-center bg-slate-900/80 p-4 text-center text-xs text-slate-300">
                    请先在主界面上传或生成角色图片。
                  </div>
                )}
                {dragWristSide !== 'none' && (
                  <div className="pointer-events-none absolute top-2 left-2 right-2 rounded bg-slate-950/85 px-2.5 py-1.5 text-center text-[11px] font-medium text-amber-300">
                    点按或拖动画面，摆放第 {safeKfIdx + 1} 个姿势点的
                    {dragWristSide === 'left' ? '「左手」' : '「右手」'}位置
                  </div>
                )}
              </div>

              {/* Clean Transport Row */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-2">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      if (!currentClip) return;
                      if (!isPlaying && playheadRef.current >= currentClip.durationSec - 0.02) {
                        playheadRef.current = 0;
                        setPlayheadSec(0);
                      }
                      setIsPlaying((v) => !v);
                    }}
                    className="inline-flex h-8 items-center gap-1 rounded-md bg-slate-900 px-3 text-xs font-medium text-white hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {isPlaying ? (
                      <>
                        <Pause className="h-3.5 w-3.5 fill-current" /> 暂停
                      </>
                    ) : (
                      <>
                        <Play className="h-3.5 w-3.5 fill-current" /> 播放
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      updateCurrentClip((c) => ({ ...c, loop: !c.loop }))
                    }
                    className={`h-8 rounded-md px-2.5 text-xs font-medium cursor-pointer whitespace-nowrap shrink-0 ${
                      currentClip?.loop
                        ? 'bg-blue-50 text-blue-700 border border-blue-200'
                        : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {currentClip?.loop ? '循环播' : '播一次'}
                  </button>

                  <select
                    value={playbackSpeed}
                    onChange={(e) => setPlaybackSpeed(Number(e.target.value))}
                    aria-label="播放速度"
                    className="h-8 rounded-md border border-slate-200 bg-white px-1.5 text-xs font-mono tabular-nums text-slate-700"
                  >
                    <option value={0.5}>0.5x</option>
                    <option value={1}>1x</option>
                    <option value={1.5}>1.5x</option>
                  </select>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setShowBones((v) => !v)}
                    title="平时保持关闭即可；仅在排查手臂穿帮或骨架位置时开启"
                    className={`inline-flex h-8 items-center gap-1 rounded-md px-2 text-[11px] font-medium cursor-pointer whitespace-nowrap shrink-0 ${
                      showBones
                        ? 'bg-slate-800 text-white'
                        : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {showBones ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                    参考线
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowGuideLegend((v) => !v)}
                    aria-label="什么是参考线"
                    title="查看参考线说明"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-500 hover:bg-slate-50 cursor-pointer shrink-0"
                  >
                    <HelpCircle className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {(showBones || showGuideLegend) && (
                <div className="rounded-md border border-slate-200 bg-white px-3 py-2 text-[11px] leading-relaxed text-slate-600">
                  <span className="font-semibold text-slate-800">参考线是什么？</span>
                  紫线代表脊柱中轴，青/绿线代表左右手臂与 21 个手指骨点，蓝虚线是躯干防变形保护区。
                  <span className="font-medium text-slate-800">
                    做动作时无需开启，觉得画面乱时点「参考线」关掉即可。
                  </span>
                </div>
              )}

              {/* Intuitive Timeline & Keyframe Storyboard */}
              <div className="rounded-lg border border-slate-200 bg-white p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-800">
                    动画进度与姿势点
                  </span>
                  <span className="font-mono text-[11px] tabular-nums text-slate-500">
                    {playheadSec.toFixed(1)}s / {durationSec.toFixed(1)}s
                  </span>
                </div>

                {/* Progress Track with Proportional Keyframe Markers */}
                <div className="relative pt-1">
                  <input
                    type="range"
                    min={0}
                    max={durationSec}
                    step={0.01}
                    value={Math.min(durationSec, playheadSec)}
                    onChange={(e) => handleScrubSec(Number(e.target.value))}
                    aria-label="拖动查看每一秒的动作"
                    className="h-2.5 sm:h-2 w-full cursor-pointer accent-blue-600"
                  />
                  {/* Relative marker ticks */}
                  <div className="relative h-3 mx-1">
                    {currentClip?.keyframes.map((kf, idx) => (
                      <button
                        key={`tick-${idx}-${kf.t}`}
                        type="button"
                        onClick={() => jumpToKeyframe(idx)}
                        style={{ left: `${Math.max(0, Math.min(100, kf.t * 100))}%` }}
                        title={`跳到第 ${idx + 1} 个姿势点 (${(kf.t * durationSec).toFixed(1)}s)`}
                        className={`absolute top-0 -translate-x-1/2 h-2.5 w-2.5 rotate-45 border cursor-pointer transition-transform ${
                          idx === safeKfIdx
                            ? 'scale-125 border-slate-900 bg-blue-600'
                            : 'border-slate-400 bg-white hover:bg-slate-200'
                        }`}
                      />
                    ))}
                  </div>
                </div>

                {/* Keyframe Selector Chips + Touch Drag Controls */}
                <div className="flex flex-wrap items-center gap-1.5">
                  {currentClip?.keyframes.map((kf, idx) => {
                    const isSelected = idx === safeKfIdx;
                    const sec = (kf.t * durationSec).toFixed(1);
                    return (
                      <button
                        key={`kf-${kf.t}-${idx}`}
                        type="button"
                        onClick={() => {
                          jumpToKeyframe(idx);
                          setActiveTab('inspector');
                        }}
                        className={`inline-flex h-7 items-center gap-1 rounded-md px-2 font-mono text-[11px] tabular-nums cursor-pointer whitespace-nowrap transition-colors ${
                          isSelected
                            ? 'bg-slate-900 text-white'
                            : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        <span>姿势{idx + 1}</span>
                        <span className="opacity-70">{sec}s</span>
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={handleInsertKeyframeAtPlayhead}
                    className="inline-flex h-7 items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2 text-[11px] font-medium text-blue-700 hover:bg-blue-100 cursor-pointer whitespace-nowrap"
                  >
                    <Plus className="h-3 w-3" />
                    在当前时间加姿势
                  </button>
                </div>

                {/* Direct Hand Drag Shortcuts */}
                <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-slate-100 pt-2">
                  <span className="text-[11px] text-slate-500">
                    想直接摆手？点按钮后在画面上拖动：
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        setDragWristSide((s) => (s === 'left' ? 'none' : 'left'))
                      }
                      className={`inline-flex h-7 items-center gap-1 rounded-md px-2 text-[11px] font-medium cursor-pointer whitespace-nowrap ${
                        dragWristSide === 'left'
                          ? 'bg-amber-500 text-white'
                          : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <Hand className="h-3 w-3" />
                      {dragWristSide === 'left' ? '正在拖左手' : '拖左手'}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setDragWristSide((s) => (s === 'right' ? 'none' : 'right'))
                      }
                      className={`inline-flex h-7 items-center gap-1 rounded-md px-2 text-[11px] font-medium cursor-pointer whitespace-nowrap ${
                        dragWristSide === 'right'
                          ? 'bg-amber-500 text-white'
                          : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <Hand className="h-3 w-3" />
                      {dragWristSide === 'right' ? '正在拖右手' : '拖右手'}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* Right / Bottom Creation & Debug Workspace */}
          <section className="flex flex-1 flex-col bg-white lg:min-h-0">
            {/* Beginner-Friendly Concise Tab Bar */}
            <div className="flex items-center gap-1 overflow-x-auto border-b border-slate-200 bg-slate-50/70 px-3 sm:px-4 pt-2 shrink-0">
              <button
                type="button"
                onClick={() => setActiveTab('ai-prompt')}
                className={`inline-flex items-center gap-1.5 border-b-2 px-3 py-2.5 text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                  activeTab === 'ai-prompt'
                    ? 'border-blue-600 text-blue-700'
                    : 'border-transparent text-slate-600 hover:text-slate-900'
                }`}
              >
                <Sparkles className="h-3.5 w-3.5" />
                AI 一句话生成动作
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('inspector')}
                className={`inline-flex items-center gap-1.5 border-b-2 px-3 py-2.5 text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                  activeTab === 'inspector'
                    ? 'border-blue-600 text-blue-700'
                    : 'border-transparent text-slate-600 hover:text-slate-900'
                }`}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                手动调动作姿势
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('library')}
                className={`inline-flex items-center gap-1.5 border-b-2 px-3 py-2.5 text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                  activeTab === 'library'
                    ? 'border-blue-600 text-blue-700'
                    : 'border-transparent text-slate-600 hover:text-slate-900'
                }`}
              >
                <Film className="h-3.5 w-3.5" />
                我的动作库 ({draftClips.length})
              </button>
            </div>

            {/* Tab Panels */}
            <div className="flex-1 lg:min-h-0 lg:overflow-y-auto p-3.5 sm:p-4">
              {activeTab === 'ai-prompt' && (
                <div className="space-y-4 divide-y divide-slate-200">
                  {/* Step 1: Write what you want */}
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-xs font-semibold text-slate-900">
                          第 1 步 · 用大白话描述想要的动作
                        </h3>
                        <p className="text-[11px] text-slate-500">
                          写下动作或点一个例子，不用懂任何代码或参数。
                        </p>
                      </div>
                      <div className="flex items-center gap-1 text-[11px]">
                        <button
                          type="button"
                          onClick={() => setPromptMode('new-clip')}
                          className={`rounded-md px-2.5 py-1 font-medium cursor-pointer whitespace-nowrap ${
                            promptMode === 'new-clip'
                              ? 'bg-slate-900 text-white'
                              : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                          }`}
                        >
                          做新动作
                        </button>
                        <button
                          type="button"
                          onClick={() => setPromptMode('refine-clip')}
                          disabled={!currentClip}
                          className={`rounded-md px-2.5 py-1 font-medium cursor-pointer whitespace-nowrap disabled:opacity-40 ${
                            promptMode === 'refine-clip'
                              ? 'bg-slate-900 text-white'
                              : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                          }`}
                        >
                          改当前动作
                        </button>
                      </div>
                    </div>

                    <textarea
                      rows={2}
                      value={userSentence}
                      onChange={(e) => setUserSentence(e.target.value)}
                      placeholder="例如：右手抬起到胸前比OK手势并歪头微笑，然后轻轻挥手"
                      className="w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none"
                    />

                    <div className="flex flex-wrap items-center gap-1.5">
                      {MOTION_PROMPT_QUICK_IDEAS.map((idea) => (
                        <button
                          key={idea.id}
                          type="button"
                          onClick={() => setUserSentence(idea.sentence)}
                          className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] text-slate-700 hover:bg-slate-100 cursor-pointer whitespace-nowrap"
                        >
                          {idea.label}
                        </button>
                      ))}
                    </div>

                    <div className="flex flex-wrap items-center gap-3 pt-0.5 text-[11px]">
                      <label className="flex items-center gap-1.5 text-slate-600">
                        <span>时长</span>
                        <select
                          value={promptTargetDuration}
                          onChange={(e) => setPromptTargetDuration(e.target.value)}
                          className="h-7 rounded border border-slate-200 bg-white px-2 font-mono text-[11px] text-slate-800"
                        >
                          <option value="auto">AI 自动</option>
                          <option value="1.8">1.8 秒（轻快）</option>
                          <option value="2.8">2.8 秒（标准）</option>
                          <option value="4.0">4.0 秒（舒展）</option>
                          <option value="6.0">6.0 秒（连贯多段）</option>
                        </select>
                      </label>
                      <label className="flex items-center gap-1.5 text-slate-600">
                        <span>播放方式</span>
                        <select
                          value={promptTargetLoop}
                          onChange={(e) =>
                            setPromptTargetLoop(e.target.value as 'auto' | 'true' | 'false')
                          }
                          className="h-7 rounded border border-slate-200 bg-white px-2 text-[11px] text-slate-800"
                        >
                          <option value="auto">自动判断</option>
                          <option value="false">做完停住</option>
                          <option value="true">一直循环</option>
                        </select>
                      </label>
                    </div>
                  </div>

                  {/* Step 2: Copy Prompt — clean button first, collapsible raw text */}
                  <div className="pt-4 space-y-2.5">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                      <div>
                        <h3 className="text-xs font-semibold text-slate-900">
                          第 2 步 · 复制指令发给其它 AI
                        </h3>
                        <p className="text-[11px] text-slate-500">
                          已自动附带当前角色的身材坐标与手势规则，发给 ChatGPT / DeepSeek / Claude / 豆包 等即可。
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={handleCopyPrompt}
                        className={`inline-flex h-9 items-center justify-center gap-1.5 rounded-md px-4 text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                          copiedPrompt
                            ? 'bg-emerald-600 text-white'
                            : 'bg-slate-900 text-white hover:bg-slate-800'
                        }`}
                      >
                        {copiedPrompt ? (
                          <>
                            <Check className="h-4 w-4" />
                            已复制！去粘贴给 AI 吧
                          </>
                        ) : (
                          <>
                            <Copy className="h-4 w-4" />
                            一键复制完整指令
                          </>
                        )}
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => setShowRawPrompt((v) => !v)}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-slate-800 cursor-pointer"
                    >
                      {showRawPrompt ? (
                        <>
                          <ChevronUp className="h-3.5 w-3.5" />
                          收起详细指令内容
                        </>
                      ) : (
                        <>
                          <ChevronDown className="h-3.5 w-3.5" />
                          查看生成的指令原文（可选）
                        </>
                      )}
                    </button>

                    {showRawPrompt && (
                      <textarea
                        readOnly
                        rows={6}
                        value={generatedPrompt}
                        onFocus={(e) => e.currentTarget.select()}
                        className="w-full rounded-md border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-[11px] leading-relaxed text-slate-700 focus:border-blue-500 focus:outline-none"
                      />
                    )}
                  </div>

                  {/* Step 3: Paste Result & Watch */}
                  <div className="pt-4 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-xs font-semibold text-slate-900">
                          第 3 步 · 把 AI 回复的内容整段贴进来
                        </h3>
                        <p className="text-[11px] text-slate-500">
                          不用自己删多余文字，直接把 AI 的整条回复粘贴进来就行。
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <input
                          ref={jsonFileInputRef}
                          type="file"
                          accept=".json,application/json,text/plain"
                          onChange={handleUploadJsonFile}
                          className="hidden"
                        />
                        <button
                          type="button"
                          onClick={() => jsonFileInputRef.current?.click()}
                          className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                        >
                          <Upload className="h-3.5 w-3.5" />
                          选文件
                        </button>
                        <button
                          type="button"
                          onClick={handleParseAndImportJson}
                          className="inline-flex h-8 items-center gap-1.5 rounded-md bg-blue-600 px-3.5 text-xs font-semibold text-white hover:bg-blue-700 cursor-pointer whitespace-nowrap"
                        >
                          <Play className="h-3.5 w-3.5 fill-current" />
                          导入并立刻预览
                        </button>
                      </div>
                    </div>

                    <textarea
                      rows={4}
                      value={pasteJsonText}
                      onChange={(e) => setPasteJsonText(e.target.value)}
                      placeholder="把其它 AI 回复的代码/结果粘贴到这里，然后点「导入并立刻预览」..."
                      className="w-full rounded-md border border-slate-200 bg-white px-3 py-2 font-mono text-[11px] leading-relaxed text-slate-800 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none"
                    />

                    {parseFeedback && (
                      <div
                        className={`rounded-md border px-3 py-2 text-xs ${
                          parseFeedback.kind === 'success'
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                            : 'border-red-200 bg-red-50 text-red-700'
                        }`}
                      >
                        <p className="font-medium">{parseFeedback.message}</p>
                        {parseFeedback.warnings && parseFeedback.warnings.length > 0 && (
                          <p className="mt-1 font-mono text-[11px] opacity-85">
                            已自动优化：{parseFeedback.warnings.join('；')}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {activeTab === 'inspector' && currentClip && currentKf && (
                <div className="space-y-4 divide-y divide-slate-200">
                  {/* Beginner Guide + One-Tap Whole Pose */}
                  <div className="space-y-3">
                    <div className="rounded-md bg-blue-50/70 px-3 py-2 text-[11px] leading-relaxed text-blue-900">
                      <span className="font-semibold">新手 2 步做动画：</span>
                      先在时间轴选中第几个姿势点（比如「姿势2」），再点下面的快捷姿势或拖动滑块，动画就会在各姿势之间自动丝滑过渡。
                    </div>

                    <div className="space-y-1.5">
                      <span className="text-xs font-semibold text-slate-800">
                        一键套用第 {safeKfIdx + 1} 个姿势的造型
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {(
                          [
                            { id: 'reset', text: '站立还原' },
                            { id: 'wave', text: '👋 开心挥手' },
                            { id: 'think', text: '🤔 托腮思考' },
                            { id: 'ok', text: '👌 比 OK 欢呼' },
                            { id: 'bow', text: '🙇 礼貌鞠躬' },
                            { id: 'hips', text: '💁 双手叉腰' },
                          ] as const
                        ).map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => handleApplyWholePosePreset(p.id)}
                            className="h-8 rounded-md border border-slate-200 bg-slate-50 px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer whitespace-nowrap"
                          >
                            {p.text}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Clip Name & Total Time */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
                      <label className="flex flex-col gap-1 sm:col-span-2">
                        <span className="text-[11px] font-medium text-slate-600">动作名称</span>
                        <input
                          type="text"
                          value={currentClip.name}
                          onChange={(e) =>
                            updateCurrentClip((c) => ({ ...c, name: e.target.value }))
                          }
                          className="h-8 rounded-md border border-slate-200 bg-white px-2.5 text-xs text-slate-900 focus:border-blue-500 focus:outline-none"
                        />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="text-[11px] font-medium text-slate-600">动作类型</span>
                        <select
                          value={currentClip.category ?? 'custom'}
                          onChange={(e) =>
                            updateCurrentClip((c) => ({
                              ...c,
                              category: e.target.value as RigAnimationCategory,
                            }))
                          }
                          className="h-8 rounded-md border border-slate-200 bg-white px-2 text-xs text-slate-800"
                        >
                          {VALID_ANIMATION_CATEGORIES.map((cat) => (
                            <option key={cat} value={cat}>
                              {CATEGORY_LABELS[cat]}
                            </option>
                          ))}
                        </select>
                      </label>
                      <div className="sm:col-span-2">
                        <CompactSlider
                          label="整个动作总时长"
                          value={currentClip.durationSec}
                          min={0.6}
                          max={12}
                          step={0.1}
                          unit=" 秒"
                          onChange={(val) =>
                            updateCurrentClip((c) => ({ ...c, durationSec: val }))
                          }
                        />
                      </div>
                      <div className="flex items-end sm:justify-end">
                        <button
                          type="button"
                          onClick={handleMirrorArmsOnKeyframe}
                          className="h-8 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                        >
                          左右手动作对调
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Selected Keyframe Timing */}
                  <div className="pt-3.5 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-900 font-mono tabular-nums">
                        正在编辑：姿势 {safeKfIdx + 1}（第 {(currentKf.t * currentClip.durationSec).toFixed(2)} 秒处）
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={handleDuplicateKeyframe}
                          className="h-7 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                        >
                          复制这个姿势
                        </button>
                        <button
                          type="button"
                          onClick={handleDeleteKeyframe}
                          disabled={currentClip.keyframes.length <= 2}
                          className="inline-flex h-7 items-center gap-1 rounded-md border border-red-200 bg-red-50 px-2.5 text-xs font-medium text-red-600 hover:bg-red-100 disabled:opacity-40 cursor-pointer whitespace-nowrap"
                        >
                          <Trash2 className="h-3 w-3" />
                          删除
                        </button>
                      </div>
                    </div>

                    <CompactSlider
                      label="这个姿势出现在第几拍"
                      hint="0 = 动画开头，0.5 = 动画正中间，1 = 动画结束"
                      value={currentKf.t}
                      min={0}
                      max={1}
                      step={0.01}
                      onChange={(val) => {
                        setIsPlaying(false);
                        updateCurrentKeyframe((kf) => ({ ...kf, t: val }));
                        const nextSec = val * currentClip.durationSec;
                        playheadRef.current = nextSec;
                        setPlayheadSec(nextSec);
                      }}
                    />
                  </div>

                  {/* Body & Head Plain-Chinese Sliders */}
                  <div className="pt-3.5 space-y-3">
                    <h4 className="text-xs font-semibold text-slate-900">身体与头部姿态</h4>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2.5">
                      <CompactSlider
                        label="身体左右摆动"
                        hint="左滑向左移，右滑向右移"
                        value={currentKf.spine?.leanX ?? 0}
                        min={-40}
                        max={40}
                        step={0.5}
                        unit="px"
                        onChange={(v) =>
                          updateCurrentKeyframe((kf) => ({
                            ...kf,
                            spine: { ...kf.spine, leanX: v },
                          }))
                        }
                      />
                      <CompactSlider
                        label="身体上下起伏"
                        hint="左滑起身，右滑下蹲/鞠躬"
                        value={currentKf.spine?.leanY ?? 0}
                        min={-40}
                        max={40}
                        step={0.5}
                        unit="px"
                        onChange={(v) =>
                          updateCurrentKeyframe((kf) => ({
                            ...kf,
                            spine: { ...kf.spine, leanY: v },
                          }))
                        }
                      />
                      <CompactSlider
                        label="身体倾斜角度"
                        value={currentKf.spine?.tiltDeg ?? 0}
                        min={-18}
                        max={18}
                        step={0.5}
                        unit="°"
                        onChange={(v) =>
                          updateCurrentKeyframe((kf) => ({
                            ...kf,
                            spine: { ...kf.spine, tiltDeg: v },
                          }))
                        }
                      />
                      <CompactSlider
                        label="呼吸 / 靠前缩放"
                        value={currentKf.spine?.scale ?? 1.0}
                        min={0.92}
                        max={1.1}
                        step={0.005}
                        onChange={(v) =>
                          updateCurrentKeyframe((kf) => ({
                            ...kf,
                            spine: { ...kf.spine, scale: v },
                          }))
                        }
                      />
                      <CompactSlider
                        label="转头看左右"
                        value={currentKf.head?.yaw ?? 0}
                        min={-0.65}
                        max={0.65}
                        step={0.02}
                        onChange={(v) =>
                          updateCurrentKeyframe((kf) => ({
                            ...kf,
                            head: { ...kf.head, yaw: v },
                          }))
                        }
                      />
                      <CompactSlider
                        label="低头 / 抬头"
                        hint="左滑低头，右滑抬头"
                        value={currentKf.head?.pitch ?? 0}
                        min={-0.65}
                        max={0.65}
                        step={0.02}
                        onChange={(v) =>
                          updateCurrentKeyframe((kf) => ({
                            ...kf,
                            head: { ...kf.head, pitch: v },
                          }))
                        }
                      />
                      <CompactSlider
                        label="卖萌歪头角度"
                        value={currentKf.head?.rollDeg ?? 0}
                        min={-16}
                        max={16}
                        step={0.5}
                        unit="°"
                        onChange={(v) =>
                          updateCurrentKeyframe((kf) => ({
                            ...kf,
                            head: { ...kf.head, rollDeg: v },
                          }))
                        }
                      />
                      <CompactSlider
                        label="眉毛挑起幅度"
                        value={currentKf.browLift ?? 0}
                        min={-0.5}
                        max={1.0}
                        step={0.05}
                        onChange={(v) =>
                          updateCurrentKeyframe((kf) => ({ ...kf, browLift: v }))
                        }
                      />
                    </div>
                  </div>

                  {/* Left & Right Arms */}
                  {(['left', 'right'] as const).map((side) => {
                    const key = side === 'left' ? 'leftArm' : 'rightArm';
                    const arm = currentKf[key] ?? {};
                    const label = side === 'left' ? '左手臂与手势' : '右手臂与手势';
                    return (
                      <div key={side} className="pt-3.5 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h4 className="text-xs font-semibold text-slate-900">{label}</h4>
                          <div className="flex flex-wrap items-center gap-1">
                            {(
                              [
                                { id: 'rest', text: '放下' },
                                { id: 'chest', text: '放到胸前' },
                                { id: 'chin', text: '托腮' },
                                { id: 'wave', text: '举手挥舞' },
                                { id: 'hip', text: '叉腰' },
                              ] as const
                            ).map((snap) => (
                              <button
                                key={snap.id}
                                type="button"
                                onClick={() => handleQuickWristSnap(side, snap.id)}
                                className="h-7 rounded-md border border-slate-200 bg-slate-50 px-2 text-[11px] font-medium text-slate-700 hover:bg-slate-100 cursor-pointer whitespace-nowrap"
                              >
                                {snap.text}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2.5">
                          <CompactSlider
                            label="手左右移动"
                            value={arm.wristOffset?.x ?? 0}
                            min={-260}
                            max={260}
                            step={2}
                            unit="px"
                            onChange={(v) =>
                              updateCurrentKeyframe((kf) => ({
                                ...kf,
                                [key]: {
                                  ...kf[key],
                                  wristPos: undefined,
                                  wristOffset: {
                                    x: v,
                                    y: kf[key]?.wristOffset?.y ?? 0,
                                  },
                                },
                              }))
                            }
                          />
                          <CompactSlider
                            label="手抬高 / 放下"
                            hint="向左拉把手抬高，向右拉把手放下"
                            value={arm.wristOffset?.y ?? 0}
                            min={-280}
                            max={200}
                            step={2}
                            unit="px"
                            onChange={(v) =>
                              updateCurrentKeyframe((kf) => ({
                                ...kf,
                                [key]: {
                                  ...kf[key],
                                  wristPos: undefined,
                                  wristOffset: {
                                    x: kf[key]?.wristOffset?.x ?? 0,
                                    y: v,
                                  },
                                },
                              }))
                            }
                          />
                          <CompactSlider
                            label="肩膀上下耸动"
                            value={arm.shoulderLift ?? 0}
                            min={-25}
                            max={45}
                            step={1}
                            onChange={(v) =>
                              updateCurrentKeyframe((kf) => ({
                                ...kf,
                                [key]: { ...kf[key], shoulderLift: v },
                              }))
                            }
                          />
                          <CompactSlider
                            label="手腕摇摆角度"
                            value={arm.wristWaveDeg ?? 0}
                            min={-55}
                            max={55}
                            step={1}
                            unit="°"
                            onChange={(v) =>
                              updateCurrentKeyframe((kf) => ({
                                ...kf,
                                [key]: { ...kf[key], wristWaveDeg: v },
                              }))
                            }
                          />
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-0.5">
                          <label className="flex flex-col gap-1">
                            <span className="text-[11px] font-medium text-slate-600">比什么手势</span>
                            <select
                              value={arm.poseClass ?? 'neutral'}
                              onChange={(e) =>
                                updateCurrentKeyframe((kf) => ({
                                  ...kf,
                                  [key]: {
                                    ...kf[key],
                                    poseClass: e.target.value as HandPoseClass,
                                  },
                                }))
                              }
                              className="h-8 rounded-md border border-slate-200 bg-white px-2 text-xs text-slate-800"
                            >
                              {VALID_HAND_POSES.map((p) => (
                                <option key={p} value={p}>
                                  {HAND_POSE_LABELS[p]}
                                </option>
                              ))}
                            </select>
                          </label>

                          <label className="flex flex-col gap-1">
                            <span className="text-[11px] font-medium text-slate-600">手在身体哪一侧</span>
                            <select
                              value={arm.zLayer ?? 'front-of-torso'}
                              onChange={(e) =>
                                updateCurrentKeyframe((kf) => ({
                                  ...kf,
                                  [key]: {
                                    ...kf[key],
                                    zLayer: e.target.value as 'front-of-torso' | 'behind-torso',
                                  },
                                }))
                              }
                              className="h-8 rounded-md border border-slate-200 bg-white px-2 text-xs text-slate-800"
                            >
                              <option value="front-of-torso">在身体前面（常用）</option>
                              <option value="behind-torso">背在身体后面</option>
                            </select>
                          </label>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {activeTab === 'library' && (
                <div className="space-y-4 divide-y divide-slate-200">
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-xs font-semibold text-slate-900">
                        全部已保存动作
                      </h3>
                      <button
                        type="button"
                        onClick={() => {
                          const defaults = buildCharacterDefaultAnimations(
                            'stylized',
                            speciesOrLabel,
                            mouthStyle
                          );
                          commitDraftClips(defaults);
                          setSelectedClipId(defaults[0]?.id ?? '');
                          setSelectedKfIdx(0);
                          playheadRef.current = 0;
                          setPlayheadSec(0);
                        }}
                        className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        恢复默认动作
                      </button>
                    </div>

                    <div className="divide-y divide-slate-200 rounded-lg border border-slate-200">
                      {draftClips.map((clip) => {
                        const isSel = clip.id === currentClip?.id;
                        return (
                          <div
                            key={clip.id}
                            className={`flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 px-3 py-2.5 text-xs ${
                              isSel ? 'bg-blue-50/70' : 'bg-white'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedClipId(clip.id);
                                setSelectedKfIdx(0);
                                playheadRef.current = 0;
                                setPlayheadSec(0);
                                setIsPlaying(true);
                              }}
                              className="min-w-0 flex-1 text-left cursor-pointer"
                            >
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                <span className="truncate font-semibold text-slate-900">
                                  {clip.name}
                                </span>
                                <span className="font-mono text-[11px] tabular-nums text-slate-500">
                                  {clip.durationSec.toFixed(1)}s · {clip.keyframes.length}个姿势 ·{' '}
                                  {clip.loop ? '循环' : '单次'}
                                </span>
                              </div>
                              {clip.description && (
                                <p className="truncate text-[11px] text-slate-500">
                                  {clip.description}
                                </p>
                              )}
                            </button>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  const dup: RigAnimationClip = {
                                    ...cloneClip(clip),
                                    id: `${clip.id}-copy-${Date.now().toString().slice(-4)}`,
                                    name: `${clip.name} 副本`,
                                  };
                                  commitDraftClips([...draftClips, dup]);
                                  setSelectedClipId(dup.id);
                                }}
                                className="h-7 rounded-md border border-slate-200 bg-white px-2.5 text-xs text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                              >
                                复制
                              </button>
                              <button
                                type="button"
                                disabled={draftClips.length <= 1}
                                onClick={() => {
                                  const remaining = draftClips.filter((c) => c.id !== clip.id);
                                  commitDraftClips(remaining);
                                  if (selectedClipId === clip.id && remaining[0]) {
                                    setSelectedClipId(remaining[0].id);
                                  }
                                }}
                                className="h-7 rounded-md border border-red-200 bg-red-50 px-2.5 text-xs text-red-600 hover:bg-red-100 disabled:opacity-40 cursor-pointer whitespace-nowrap"
                              >
                                删除
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Export / Backup */}
                  {currentClip && (
                    <div className="pt-4 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-800">
                          导出与备份动作文件
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={handleCopyClipJson}
                            className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                          >
                            {copiedClipJson ? (
                              <>
                                <Check className="h-3.5 w-3.5 text-emerald-600" />
                                已复制
                              </>
                            ) : (
                              <>
                                <Copy className="h-3.5 w-3.5" />
                                复制动作数据
                              </>
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={handleExportClipJson}
                            className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                          >
                            <Download className="h-3.5 w-3.5" />
                            下载备份
                          </button>
                        </div>
                      </div>

                      <pre className="max-h-48 overflow-auto rounded-md border border-slate-200 bg-slate-50 p-3 font-mono text-[11px] leading-relaxed text-slate-700">
                        {JSON.stringify(currentClip, null, 2)}
                      </pre>
                    </div>
                  )}
                </div>
              )}
            </div>
          </section>
        </div>

        {/* Sticky Mobile Bottom CTA Bar so mobile users can apply & play effortlessly */}
        <footer className="flex sm:hidden items-center justify-between gap-2 border-t border-slate-200 bg-white px-3 py-2.5 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="h-9 rounded-md border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
          >
            关闭
          </button>
          <button
            type="button"
            onClick={handleApplyAndPlayOnStage}
            disabled={!currentClip}
            className="flex-1 inline-flex h-9 items-center justify-center gap-1.5 rounded-md bg-blue-600 px-4 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            <Play className="h-3.5 w-3.5 fill-current" />
            应用到主舞台并播放
          </button>
        </footer>
      </div>
    </div>
  );
};
