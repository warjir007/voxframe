/** Canvas size, finger metadata, pose options and joint labels. */
import type { HandPoseClass } from '../../../core/types';
import type { HandPointId, FingerMeta } from './types';

export const CANVAS_SIZE = 1000;

export const FINGER_META: FingerMeta[] = [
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

export const POSE_OPTIONS: Array<{ id: HandPoseClass; label: string; zh: string }> = [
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

export const VALID_POSES = new Set<HandPoseClass>(POSE_OPTIONS.map((p) => p.id));

export const JOINT_LABELS: Record<HandPointId, string> = {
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
