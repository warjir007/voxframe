/** Canvas size and hand-pose / category labels. */
import type { HandPoseClass, RigAnimationCategory } from '../../../core/types';

export const CANVAS_SIZE = 1000;

export const HAND_POSE_LABELS: Record<HandPoseClass, string> = {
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

export const CATEGORY_LABELS: Record<RigAnimationCategory, string> = {
  idle: '待机呼吸',
  greeting: '打招呼 / 礼仪',
  action: '日常动作',
  emotion: '情绪表达',
  dance: '律动 / 舞蹈',
  combat: '帅气 / 战斗',
  custom: '自定义',
};
