// Split from ocularExpression.ts (behaviour-preserving modularization): types responsibility.
import { AvatarExpression, EmotionOcularConfigMap, EyeMotionConfig, EyeState, GesturePoseState } from '../../../core/types';

export interface EmotionEyeProfile {
  /** Base horizontal gaze [-0.6, 0.6], + = viewer right */
  x: number;
  /** Base vertical gaze [-0.45, 0.45], + = UP, - = DOWN */
  y: number;
  /** Target pupil scale [0.85, 1.20] */
  pupil: number;
  /** Saccade amplitude in normalized eyeball units */
  saccade: number;
  /** Minimum saccade interval (seconds, >= 0.4s) */
  saccadeMinSec: number;
  /** Maximum saccade interval (seconds) */
  saccadeMaxSec: number;
  /** Average blink cadence (seconds) */
  blinkPeriodSec: number;
  /** Average blink duration (seconds) */
  blinkDurSec: number;
  /** Upper eyelid aperture offset (-0.72..0.28) */
  upperLidOpen: number;
  /** Lower eyelid raise (0..0.48) */
  lowerLidRaise: number;
  /** Smiling eye / Duchenne crescent weight (0..1) */
  eyeSmile: number;
  /** Outer periocular squint (0..1) */
  outerSquint: number;
  /** Camera / listener fixation tendency (0..1) */
  camBias: number;
  /** Sparse crisp saccades (angry) vs slow drift (sad/bored) */
  sharpSaccade?: boolean;
  /** Large initial saccade then brief freeze (surprise/shocked) */
  surpriseLock?: boolean;
}

export interface OcularFrameState {
  eyeState: EyeState;
  /** Live2D/Spine standard normalized eyeball X [-0.6, 0.6], + = viewer right */
  eyeBallX: number;
  /** Live2D/Spine standard normalized eyeball Y [-0.45, 0.45], + = UP, - = DOWN */
  eyeBallY: number;
  /** Synchronized horizontal gaze [-0.6, 0.6] (mirrors eyeBallX) */
  gazeXNorm: number;
  /** Canvas-Y-down normalized gaze [-0.45, 0.45] (mirrors -eyeBallY for renderer) */
  gazeYNorm: number;
  /** Corneal specular highlight horizontal offset */
  highlightX: number;
  /** Corneal specular highlight vertical offset */
  highlightY: number;
  saccadeX: number;
  saccadeY: number;
  eyeLOpen: number;
  eyeROpen: number;
  eyeLSmile: number;
  eyeRSmile: number;
  browLY: number;
  browRY: number;
  gazeAversion?: number;
  blinkLeft: number;
  blinkRight: number;
  upperLidOpen: number;
  upperLidOpenLeft?: number;
  upperLidOpenRight?: number;
  lowerLidRaise: number;
  lowerLidRaiseLeft?: number;
  lowerLidRaiseRight?: number;
  outerSquint: number;
  innerBrowLeft: number;
  innerBrowRight: number;
  browPeakLeft: number;
  browPeakRight: number;
  browTailLeft: number;
  browTailRight: number;
  browFurrow: number;
  browTension?: number;
  glabellaCrease: number;
  procerusTension?: number;
  foreheadCrease: number;
  beatActive?: boolean;
  headOffsetX: number;
  headOffsetY: number;
  headTiltRad: number;
  headYaw: number;
  headPitch: number;
  AngleX: number;
  AngleY: number;
  microSaccadeX?: number;
  microSaccadeY?: number;
  isMicroSaccade?: boolean;
  pupilScale?: number;
  catchlightBoost?: number;
  irisSparkle?: number;
  tearGlisten?: number;
  upperLidShadow?: number;
  irisScale?: number;
  squint?: number;
  emotionClosure?: number;
  browLidCoupling?: number;
  blinkCD?: number;
  mouseTargetPx?: { x: number; y: number } | null;
  mouseMix?: number;
  _emotion?: AvatarExpression;
  _isLive?: boolean;
  _speaking?: boolean;
  _pauseMs?: number;
  _emphasis?: boolean;
  _speechRate?: number;
  _loudness01?: number;
}

export interface EyeAnchorNormalized {
  x: number;
  y: number;
  r: number;
  irisScale?: number;
}

export interface BuiltEyeGeometry {
  side: 'left' | 'right';
  cx: number;
  cy: number;
  r: number;
  irisR: number;
  pupilR: number;
  highlightR: number;
  maxOffset: number;
  offsetX: number;
  offsetY: number;
  highlightX: number;
  highlightY: number;
  squint: number;
  lidScaleY: number;
  blink: number;
  irisScale: number;
}

export interface BuildEyesInput {
  leftAnchor: EyeAnchorNormalized;
  rightAnchor: EyeAnchorNormalized;
  width: number;
  height: number;
  lookX?: number;
  lookY?: number;
  leftLookX?: number;
  leftLookY?: number;
  rightLookX?: number;
  rightLookY?: number;
  irisScale?: number;
  pupilScale?: number;
  squint?: number;
  blinkLeft?: number;
  blinkRight?: number;
}

export interface ComputeOcularInput {
  timeSec: number;
  expression: AvatarExpression;
  gesture?: GesturePoseState | null;
  openness: number;
  spread?: number;
  roundness?: number;
  volumeDb?: number;
  peakHz?: number;
  f0Hz?: number;
  speechRate?: number;
  spokenText?: string;
  pauseMs?: number;
  speaking?: boolean;
  emphasis?: boolean;
  isLive: boolean;
  previewEmotionOnly?: boolean;
  eyebrowRaise?: number;
  browLidCoupling?: number;
  browSensitivity?: number;
  speechProsodyMotion?: boolean;
  emotionIntensity?: number;
  /** Emotion-engine arousal -1..1: blink/breath cadence coupling. */
  emotionArousal?: number;
  scriptedEyeHold?: boolean;
  mouseTargetPx?: { x: number; y: number } | null;
  eyeMotionConfig?: EyeMotionConfig | null;
}

export interface EmotionHeadProfile {
  basePitch: number;       // -0.5..0.5 (+ = chin up / 抬头, - = chin down / 低头)
  baseYaw: number;         // -0.4..0.4 (+ = turn viewer right, - = turn viewer left)
  baseRoll: number;        // -0.08..0.08 rad (+ = tilt clockwise)
  nodAmp: number;          // conversational nod & pitch modulation amplitude
  yawAmp: number;          // conversational horizontal turn amplitude
  rollAmp: number;         // conversational head tilt amplitude
  cadence: number;         // motion tempo multiplier
  upwardOnEmphasis: number;// +1 = lift head on vocal emphasis, -1 = drive chin down firmly
}

export interface MicroSaccadeResult {
  x: number;
  y: number;
  isJump: boolean;
  tremorAmp: number;
  staticGazeDuration: number;
}

export interface EmotionOcularImportResult {
  ok: boolean;
  map: EmotionOcularConfigMap;
  transitionMs?: number;
  count: number;
  warnings: string[];
  error?: string;
}
