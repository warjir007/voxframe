// Session, chat, meet, telemetry, export and emotion types — split from core/types.ts by domain.

export type AudioInputMode =
  | 'microphone'
  | 'livecall'
  | 'typetotalk'
  | 'tts'
  | 'audiofile';

export interface SearchSource {
  title: string;
  uri: string;
}

export interface AvatarChatMessage {
  id: string;
  role: 'user' | 'avatar';
  text: string;
  expression?: AvatarExpression;
  sources?: SearchSource[];
  searchQueries?: string[];
  timestamp: number;
}

export type DefaultLanguage =
  | 'auto'
  | 'en-US'
  | 'zh-CN'
  | 'ja-JP'
  | 'ko-KR'
  | 'es-ES'
  | 'fr-FR'
  | 'de-DE';

export interface MeetSpaceConfig {
  accessType?: 'ACCESS_TYPE_UNSPECIFIED' | 'OPEN' | 'TRUSTED' | 'RESTRICTED';
  entryPointAccess?: 'ENTRY_POINT_ACCESS_UNSPECIFIED' | 'ALL' | 'CREATOR_APP_ONLY';
}

export interface MeetSpace {
  name: string; // e.g. spaces/abc-defg-hij
  meetingUri: string;
  meetingCode: string;
  config?: MeetSpaceConfig;
  activeConference?: {
    conferenceRecord?: string;
  };
}

export interface ConferenceRecord {
  name: string;
  startTime?: string;
  endTime?: string;
  expireTime?: string;
  space?: string;
}

export interface LipSyncTelemetry {
  openness: number; // 0..1
  spread: number;   // -0.55..0.85
  roundness?: number; // 0..1
  lipPress?: number;  // 0..1
  labiodental?: number; // 0..1
  tongueLift?: number; // 0..1
  visemeClass?: string; // Classified articulatory posture label
  volumeDb: number;
  peakHz: number;
}

export interface SyncExportConfig {
  audioOffsetSec: number;
  segmentFrames: number;
  overlapFrames: number;
}

export interface SyncSegmentSpec {
  segmentIndex: number;
  coreStart: number;
  coreEnd: number;
  winStart: number;
  winEnd: number;
}

export interface SyncCheckReport {
  engine: 'syncnet-cli' | 'av-correlation-fallback';
  passed: boolean;
  fps: number;
  isCfr25: boolean;
  audioSampleRate: number;
  audioChannels: number;
  audioDurationSec: number;
  actualVideoFrames: number;
  expectedVideoFrames: number;
  frameCountMatch: boolean;
  appliedAudioOffsetSec: number;
  estimatedOffsetFrames: number;
  estimatedOffsetMs: number;
  confidenceScore: number; // 0..10 SyncNet-style confidence margin
  correlationPeak: number; // 0..1 normalized correlation
  message: string;
}

export interface SyncExportResult {
  jobId: string;
  videoUrl: string;
  durationSec: number;
  totalFrames: number;
  segmentCount: number;
  syncReport: SyncCheckReport;
}

export type EyeState =
  | 'eye-open'
  | 'half-closed'
  | 'closed'
  | 'squint'
  | 'wide-eye';

export type EyeTrackingMode =
  | 'viewer'
  | 'cursor'
  | 'target'
  | 'head'
  | 'conversation';

export type AvatarExpression =
  | 'neutral'
  | 'joy'
  | 'happy'
  | 'excited'
  | 'playful'
  | 'surprise'
  | 'thoughtful'
  | 'confused'
  | 'angry'
  | 'energy'
  | 'sarcastic'
  | 'sad'
  | 'shocked'
  | 'confident'
  | 'curious'
  | 'amused'
  | 'shy'
  | 'bored'
  | 'skeptical'
  | 'trust'
  | 'anxious'
  | 'fatigued'
  | 'ashamed'
  | 'suspicious';

export interface EmotionOcularMapping {
  pupilX: number;           // -1..1 horizontal pupil/iris gaze offset (+ viewer right)
  pupilY: number;           // -1..1 vertical pupil/iris gaze offset (+ up, - down)
  eyelidClosure: number;    // -0.35..1.0 eyelid closure delta (- = wide open, + = closed)
  pupilDilation?: number;   // 0.60..1.40 pupil dilation/constriction multiplier (default 1.0)
  squint?: number;          // 0..1.0 Duchenne smiling squint & lower-lid compression (default from emotion profile)
  browHeight?: number;      // -1..1 emotional eyebrow height offset (+ up, - down)
  browArch?: number;        // -1..1 emotional mid-brow peak curvature (+ high arch dome, - flat compress)
  browTilt?: number;        // -1..1 emotional inner-vs-outer slant (- sad inner-up/tail-down, + angry V-brow)
  browPinch?: number;       // 0..1 emotional glabella inward pinch & corrugator furrow tension
  browLidCoupling?: number; // 0..2.0 brow-to-eyelid/periocular muscle linkage multiplier (default 1.0)
  saccadeAmp?: number;      // 0..2.5x micro-saccade & physiological gaze jitter multiplier (default 1.0)
  blinkCadence?: number;    // 0.2..3.0x blink frequency cadence multiplier (default 1.0)
  catchlight?: number;      // 0.4..2.0x corneal specular sparkle & tear glisten multiplier (default 1.0)
}

export type EmotionOcularConfigMap = Partial<Record<AvatarExpression, EmotionOcularMapping>>;
