import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  Crosshair,
  Eye,
  FileUp,
  Glasses,
  Grid3x3,
  Hand,
  Lock,
  Mic,
  Pause,
  PersonStanding,
  Play,
  Redo2,
  Repeat,
  RotateCcw,
  RotateCw,
  Save,
  Shield,
  Smile,
  Sparkles,
  Square,
  Undo2,
  Unlock,
} from 'lucide-react';
import {
  BASE_LIP_CONTOUR_ANCHORS,
  DEFAULT_PERSPECTIVE_OCCLUSION,
  DEFAULT_THROAT_CONFIG,
  DEFAULT_VISEME_TUNING_ENTRY,
  formatLipAnchorKeyString,
  getBrowAnchorCount,
  getCoincidentLipPairsSummary,
  getEyeContourAnchorCount,
  getEyeCustomConfig,
  getEyeIrisScale,
  getEyeNormalizedRadius,
  getHiddenLidAnchorCount,
  getMouthPerspectiveConfig,
  getThroatConfig,
  getTotalLipContourAnchorCount,
  MAX_BROW_ANCHORS_PER_BROW,
  MAX_EYE_CONTOUR_ANCHORS_PER_EYE,
  MAX_FACE_EXTRA,
  MAX_HAIR_EXTRA,
  MAX_HIDDEN_LID_ANCHORS_PER_EYE,
  MAX_IRIS_SCALE,
  MAX_LIP_CONTOUR_ANCHORS,
  MIN_IRIS_SCALE,
  resolveContourPointByKey,
  resolveFullLandmarks,
  VISEME_TUNING_IDS,
} from '../../lib/anchorStorage';
import {
  deriveDefaultArmpitPoint,
  deriveDefaultUpperArmEdgePoint,
} from '../../lib/bodyRigEngine';
import { ORAL_VISEME_PRESETS, type OralDebugPoseParams } from '../../lib/oralPresets';
import { ANCHOR_META, type AnchorOrganTab } from '../../lib/anchorTransforms';
import type {
  BodyRigState,
  DentalArchConfig,
  EyebrowStylePreset,
  EyeCustomConfig,
  EyePerspectiveOcclusion,
  FaceLandmarks,
  HandKeypoints21,
  MouthExpressiveConfig,
  Point2D,
  ThroatMotionConfig,
  VisemeTuningEntry,
  VisemeTuningId,
} from '../../types';
import { clampTongueShapeConfig } from '../../lib/dentalConfig';

/** Shared anchor-editor helpers: labels, point resolvers, swatches, drag-scroll.
 *  Region sections import from here; they never import each other. */
export const BODY_JOINT_LABELS: Record<string, string> = {
  neck: 'Neck 颈部',
  chest: 'Chest 胸腔',
  pelvis: 'Pelvis 骨盆',
  'l-shoulder-top': 'L Top Edge 左肩上缘',
  'l-shoulder': 'L Shoulder 左肩',
  'l-armpit': 'L Armpit 左腋下',
  'l-elbow': 'L Elbow 左肘',
  'l-wrist': 'L Wrist 左腕',
  'l-palm': 'L Palm 左手掌',
  'r-shoulder-top': 'R Top Edge 右肩上缘',
  'r-shoulder': 'R Shoulder 右肩',
  'r-armpit': 'R Armpit 右腋下',
  'r-elbow': 'R Elbow 右肘',
  'r-wrist': 'R Wrist 右腕',
  'r-palm': 'R Palm 右手掌',
  'ik-left': 'L IK Wrist 左腕目标',
  'ik-right': 'R IK Wrist 右腕目标',
  'l-hip': 'L Hip 左髋',
  'l-knee': 'L Knee 左膝',
  'l-ankle': 'L Ankle 左踝',
  'l-foot': 'L Foot 左脚',
  'r-hip': 'R Hip 右髋',
  'r-knee': 'R Knee 右膝',
  'r-ankle': 'R Ankle 右踝',
  'r-foot': 'R Foot 右脚',
};

export function getAnchorDisplayLabel(key: string): string {
  const meta = ANCHOR_META.find((m) => m.key === key);
  if (meta) return meta.zh;
  if (key.startsWith('leftEyeEdge:') || key.startsWith('rightEyeEdge:')) {
    const isLeft = key.startsWith('leftEyeEdge:');
    const dir = key.split(':')[1];
    const dirZh = dir === 'top' ? '上缘' : dir === 'right' ? '右缘' : dir === 'bottom' ? '下缘' : '左缘';
    return `${isLeft ? '左' : '右'}眼球${dirZh}`;
  }
  if (key.startsWith('upperLipExtra:')) return `上唇外沿 #${Number(key.slice('upperLipExtra:'.length)) + 1}`;
  if (key.startsWith('lowerLipExtra:')) return `下唇外沿 #${Number(key.slice('lowerLipExtra:'.length)) + 1}`;
  if (key.startsWith('leftUpperLidExtra:')) return `L上睑 #${Number(key.slice('leftUpperLidExtra:'.length)) + 1}`;
  if (key.startsWith('leftLowerLidExtra:')) return `L下睑 #${Number(key.slice('leftLowerLidExtra:'.length)) + 1}`;
  if (key.startsWith('rightUpperLidExtra:')) return `R上睑 #${Number(key.slice('rightUpperLidExtra:'.length)) + 1}`;
  if (key.startsWith('rightLowerLidExtra:')) return `R下睑 #${Number(key.slice('rightLowerLidExtra:'.length)) + 1}`;
  if (key.startsWith('leftBrowExtra:')) return `左眉 #${Number(key.slice('leftBrowExtra:'.length)) + 1}`;
  if (key.startsWith('rightBrowExtra:')) return `右眉 #${Number(key.slice('rightBrowExtra:'.length)) + 1}`;
  if (key.startsWith('hairExtra:')) return `发际线 #${Number(key.slice('hairExtra:'.length)) + 1}`;
  if (key.startsWith('faceExtra:')) return `脸廓点 #${Number(key.slice('faceExtra:'.length)) + 1}`;
  return key;
}

export function resolveBodyJointPoint(rig: BodyRigState, id: string): Point2D | undefined {
  const a = rig.anchors;
  if (id === 'neck') return a.neck;
  if (id === 'chest') return a.chestCenter;
  if (id === 'pelvis') return a.pelvis;
  if (id === 'l-shoulder') return a.leftArm.shoulder;
  if (id === 'r-shoulder') return a.rightArm.shoulder;
  if (id === 'l-shoulder-top') {
    return (
      a.leftArm.upperArmEdge ??
      deriveDefaultUpperArmEdgePoint(a.leftArm, a.neck, a.chestCenter, a.rightArm.shoulder)
    );
  }
  if (id === 'r-shoulder-top') {
    return (
      a.rightArm.upperArmEdge ??
      deriveDefaultUpperArmEdgePoint(a.rightArm, a.neck, a.chestCenter, a.leftArm.shoulder)
    );
  }
  if (id === 'l-armpit') {
    return a.leftArm.armpit ?? deriveDefaultArmpitPoint(a.leftArm, a.chestCenter, a.rightArm.shoulder);
  }
  if (id === 'r-armpit') {
    return a.rightArm.armpit ?? deriveDefaultArmpitPoint(a.rightArm, a.chestCenter, a.leftArm.shoulder);
  }
  if (id === 'l-elbow') return a.leftArm.elbow;
  if (id === 'r-elbow') return a.rightArm.elbow;
  if (id === 'l-wrist') return a.leftArm.wrist;
  if (id === 'r-wrist') return a.rightArm.wrist;
  if (id === 'l-palm') return a.leftArm.palmCenter ?? a.leftArm.wrist;
  if (id === 'r-palm') return a.rightArm.palmCenter ?? a.rightArm.wrist;
  if (id === 'ik-left') return rig.ikTargets?.leftWrist ?? a.leftArm.wrist;
  if (id === 'ik-right') return rig.ikTargets?.rightWrist ?? a.rightArm.wrist;
  if (id === 'l-hip') return a.leftLeg?.hip;
  if (id === 'l-knee') return a.leftLeg?.knee;
  if (id === 'l-ankle') return a.leftLeg?.ankle;
  if (id === 'l-foot') return a.leftLeg?.footCenter ?? a.leftLeg?.ankle;
  if (id === 'r-hip') return a.rightLeg?.hip;
  if (id === 'r-knee') return a.rightLeg?.knee;
  if (id === 'r-ankle') return a.rightLeg?.ankle;
  if (id === 'r-foot') return a.rightLeg?.footCenter ?? a.rightLeg?.ankle;
  if (id.startsWith('leftArm-') || id.startsWith('rightArm-')) {
    const isLeft = id.startsWith('leftArm-');
    const kpKey = id.slice(isLeft ? 'leftArm-'.length : 'rightArm-'.length) as keyof HandKeypoints21;
    const arm = isLeft ? a.leftArm : a.rightArm;
    if (arm.handKeypoints && kpKey in arm.handKeypoints) {
      return arm.handKeypoints[kpKey];
    }
  }
  return undefined;
}

export function resolveAnySelectedAnchorPoint(lm: FaceLandmarks, key: string): Point2D | undefined {
  const full = resolveFullLandmarks(lm);
  const contourPt = resolveContourPointByKey(full, key);
  if (contourPt) return contourPt;
  if (key.startsWith('leftEyeEdge:') || key.startsWith('rightEyeEdge:')) {
    const side: 'left' | 'right' = key.startsWith('leftEyeEdge:') ? 'left' : 'right';
    const dir = key.split(':')[1];
    const center = side === 'left' ? full.leftEye : full.rightEye;
    const rPx = getEyeNormalizedRadius(full, side) * 1000;
    const dx = dir === 'right' ? 1 : dir === 'left' ? -1 : 0;
    const dy = dir === 'bottom' ? 1 : dir === 'top' ? -1 : 0;
    return { x: center.x + dx * rPx, y: center.y + dy * rPx };
  }
  if (key.includes(':')) {
    const [arrName, idxRaw] = key.split(':');
    const idx = Number(idxRaw);
    const list = (full as unknown as Record<string, unknown>)[arrName];
    if (Array.isArray(list) && Number.isInteger(idx) && idx >= 0 && idx < list.length) {
      return list[idx] as Point2D;
    }
    return undefined;
  }
  const direct = (full as unknown as Record<string, unknown>)[key] ?? (lm as unknown as Record<string, unknown>)[key];
  if (direct && typeof (direct as Point2D).x === 'number' && typeof (direct as Point2D).y === 'number') {
    return direct as Point2D;
  }
  return undefined;
}

export const SCLERA_SWATCHES = [
  { hex: '#ffffff', label: '纯白 Pure' },
  { hex: '#faf4ea', label: '暖象牙 Ivory' },
  { hex: '#e6eef8', label: '冷蓝白 Cool' },
  { hex: '#f8d7da', label: '微粉 Blush' },
  { hex: '#fef08a', label: '金瞳 Gold' },
  { hex: '#171923', label: '暗黑 Abyss' },
];

export const LID_SWATCHES = [
  { hex: '#f1d4c4', label: '浅米肤 Porcelain' },
  { hex: '#e4b398', label: '暖蜜桃 Peach' },
  { hex: '#cf9b7c', label: '小麦 Tan' },
  { hex: '#d89ca6', label: '柔粉 Rose' },
  { hex: '#bfa9ce', label: '淡紫 Lavender' },
  { hex: '#754b3e', label: '可可 Cocoa' },
];

export const IRIS_SWATCHES = [
  { hex: '#3d2419', label: '深咖 Espresso' },
  { hex: '#8b5a2b', label: '琥珀 Amber' },
  { hex: '#2c60a3', label: '海蓝 Sapphire' },
  { hex: '#2c7858', label: '翡翠 Jade' },
  { hex: '#6f489e', label: '紫罗兰 Violet' },
  { hex: '#9e2b3e', label: '绯红 Ruby' },
];

export function useDragScroll<T extends HTMLElement = HTMLDivElement>() {
  const ref = useRef<T | null>(null);
  const isDownRef = useRef(false);
  const startXRef = useRef(0);
  const scrollLeftRef = useRef(0);
  const hasMovedRef = useRef(false);

  const onPointerDown = useCallback((e: React.PointerEvent<T>) => {
    if (e.button !== 0) return;
    const el = ref.current;
    if (!el) return;
    isDownRef.current = true;
    startXRef.current = e.clientX;
    scrollLeftRef.current = el.scrollLeft;
    hasMovedRef.current = false;

    const handleWindowMove = (ev: PointerEvent) => {
      if (!isDownRef.current || !ref.current) return;
      const dx = ev.clientX - startXRef.current;
      if (!hasMovedRef.current && Math.abs(dx) > 4) {
        hasMovedRef.current = true;
        if (ref.current) ref.current.style.cursor = 'grabbing';
      }
      if (hasMovedRef.current && ref.current) {
        ref.current.scrollLeft = scrollLeftRef.current - dx;
      }
    };

    const handleWindowUp = () => {
      isDownRef.current = false;
      if (ref.current) ref.current.style.cursor = '';
      window.removeEventListener('pointermove', handleWindowMove);
      window.removeEventListener('pointerup', handleWindowUp);
      window.removeEventListener('pointercancel', handleWindowUp);
      setTimeout(() => {
        hasMovedRef.current = false;
      }, 60);
    };

    window.addEventListener('pointermove', handleWindowMove);
    window.addEventListener('pointerup', handleWindowUp);
    window.addEventListener('pointercancel', handleWindowUp);
  }, []);

  const onClickCapture = useCallback((e: React.MouseEvent<T>) => {
    if (hasMovedRef.current) {
      e.stopPropagation();
      e.preventDefault();
      hasMovedRef.current = false;
    }
  }, []);

  return { ref, onPointerDown, onClickCapture };
}

