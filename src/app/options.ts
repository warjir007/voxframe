// Static UI option lists and storage keys.
// Split from App.tsx (behaviour-preserving modularization).
import { AvatarExpression, DefaultLanguage, VoiceOption } from '../types';

export const EMOTION_OCULAR_STORAGE_KEY = 'voxframe-emotion-ocular-map';

export const EMOTION_TRANSITION_STORAGE_KEY = 'voxframe-emotion-transition-ms';

export const CORE_EMOTION_OPTIONS: ReadonlyArray<{
  id: AvatarExpression;
  label: string;
  zh: string;
}> = [
  { id: 'neutral', label: 'Neutral', zh: '中性' },
  { id: 'happy', label: 'Happy', zh: '开心' },
  { id: 'sad', label: 'Sad', zh: '悲伤' },
  { id: 'angry', label: 'Angry', zh: '愤怒' },
  { id: 'surprise', label: 'Surprised', zh: '惊讶' },
  { id: 'fatigued', label: 'Fatigued', zh: '疲惫' },
];

export const ALL_EXPRESSION_OPTIONS: ReadonlyArray<{
  id: AvatarExpression;
  label: string;
  zh?: string;
}> = [
  { id: 'neutral', label: 'Neutral', zh: '中性' },
  { id: 'happy', label: 'Happy', zh: '开心' },
  { id: 'sad', label: 'Sad', zh: '悲伤' },
  { id: 'angry', label: 'Angry', zh: '愤怒' },
  { id: 'surprise', label: 'Surprised', zh: '惊讶' },
  { id: 'fatigued', label: 'Fatigued', zh: '疲惫' },
  { id: 'joy', label: 'Joy' },
  { id: 'excited', label: 'Excited' },
  { id: 'energy', label: 'Energy' },
  { id: 'playful', label: 'Playful' },
  { id: 'thoughtful', label: 'Thoughtful' },
  { id: 'confused', label: 'Confused' },
  { id: 'sarcastic', label: 'Sarcastic' },
  { id: 'shocked', label: 'Shocked' },
  { id: 'shy', label: 'Shy' },
  { id: 'bored', label: 'Bored' },
  { id: 'confident', label: 'Confident' },
  { id: 'curious', label: 'Curious' },
  { id: 'amused', label: 'Amused' },
  { id: 'skeptical', label: 'Skeptical' },
  { id: 'trust', label: 'Trust' },
  { id: 'anxious', label: 'Anxious' },
  { id: 'ashamed', label: 'Ashamed' },
  { id: 'suspicious', label: 'Suspicious' },
];

export const DEFAULT_LANGUAGE_OPTIONS: Array<{ id: DefaultLanguage; label: string }> = [
  { id: 'auto', label: 'Auto (Bilingual)' },
  { id: 'zh-CN', label: '中文 (普通话)' },
  { id: 'en-US', label: 'English (US)' },
  { id: 'ja-JP', label: '日本語' },
  { id: 'ko-KR', label: '한국어' },
  { id: 'es-ES', label: 'Español' },
  { id: 'fr-FR', label: 'Français' },
  { id: 'de-DE', label: 'Deutsch' },
];

export const DEFAULT_SAMPLE_SCRIPTS: Record<DefaultLanguage, string> = {
  auto: "Hello everyone! I'm joining this Google Meet session with my live lip-synced avatar.",
  'en-US': "Hello everyone! I'm joining this Google Meet session with my live lip-synced avatar.",
  'zh-CN': '大家好！我正在使用实时口型同步的虚拟形象参加这次视频会议。',
  'ja-JP': 'みなさんこんにちは！リアルタイムのリップシンクアバターで参加しています。',
  'ko-KR': '안녕하세요 여러분! 실시간 립싱크 아바타로 회의에 참여하고 있습니다.',
  'es-ES': '¡Hola a todos! Me uno a esta reunión con mi avatar con sincronización labial en vivo.',
  'fr-FR': 'Bonjour à tous ! Je rejoins cette réunion avec mon avatar synchronisé en direct.',
  'de-DE': 'Hallo zusammen! Ich nehme mit meinem Live-Lippensynchron-Avatar an diesem Meeting teil.',
};

export const CANVAS_SIZE = 720;

export const VOICE_OPTIONS: Array<{ id: VoiceOption; label: string }> = [
  { id: 'Kore', label: 'Kore (Warm Neutral)' },
  { id: 'Puck', label: 'Puck (Bright Expressive)' },
  { id: 'Zephyr', label: 'Zephyr (Crisp Conversational)' },
  { id: 'Charon', label: 'Charon (Deep Steady)' },
  { id: 'Fenrir', label: 'Fenrir (Bold Resonant)' },
];
