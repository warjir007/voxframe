// Body pose scalars: organic sway/breathing, perspective config, and the
// grounded global-transform scalars (scale/shear/tilt).
// Moved verbatim from renderLipSyncFrame; behaviour unchanged.

import { getMouthPerspectiveConfigFast } from '../../../core/anchorStorage';
import type { BodyMotionConfig, FaceLandmarks, GesturePoseState, HeartbeatState, MouthPerspectiveConfig } from '../../../core/types';
import type { EvaluatedRigAnimation } from '../../../core/types';

export interface BodySwayContext {
  landmarks: FaceLandmarks;
  timeSec: number;
  heartbeat: HeartbeatState | null | undefined;
  gesture: GesturePoseState | null | undefined;
  bodyMotion: BodyMotionConfig | null | undefined;
  effIsLive: boolean;
  openness: number;
}

export interface BodySwayResult {
  breatheY: number;
  speechBob: number;
  ambientSwayX: number;
  microTilt: number;
  poseLeanX: number;
  poseLeanY: number;
  poseTilt: number;
  poseScale: number;
  bodyFloatX: number;
  bodyFloatY: number;
  bodyFloatTilt: number;
  bodyScaleX: number;
  bodyScaleY: number;
  perspCfg: MouthPerspectiveConfig;
  perspEnabled: boolean;
  perspYawDeg: number;
  perspPitchDeg: number;
  perspJawFollow: number;
  perspFarDampen: number;
}

// Speech-activity envelope for body sway amplitude. Raw openness jumps at
// phoneme rate (5-10 Hz); feeding it straight into speechBobAmp modulated
// the whole-body transform amplitude frame-to-frame, which read as head
// edge shimmer/flicker against the background while speaking. The envelope
// attacks in ~180 ms and releases in ~450 ms, so sway grows with a phrase
// instead of twitching with every syllable. Lip sync itself is untouched.
const _speechEnv = { level: 0, t: -1 };
function speechActivityEnvelope(openness: number, timeSec: number): number {
  const target = Math.min(1, Math.max(0, openness));
  const s = _speechEnv;
  if (s.t < 0 || !Number.isFinite(timeSec)) { s.level = target; s.t = timeSec; return s.level; }
  const dt = timeSec - s.t;
  if (dt <= 0.0005) return s.level;
  if (dt > 0.5) { s.level = target; s.t = timeSec; return s.level; }
  const tau = target > s.level ? 0.18 : 0.45;
  s.level += (target - s.level) * (1 - Math.exp(-dt / tau));
  s.t = timeSec;
  return s.level;
}

/** Organic multi-harmonic body sway, breathing and perspective scalars. */
export function resolveBodySway(frame: BodySwayContext): BodySwayResult {
  const { landmarks, timeSec, heartbeat, gesture, bodyMotion, effIsLive, openness } = frame;
  // Organic multi-harmonic body sway, breathing, cardiac micro-bob, and sentence pose
  // Keep speech-coupled head bob damped & low-frequency so fast syllable bursts don't shake the head
  // Head/body follow the delayed breath level (chest first, shoulders
  // +100 ms, head later — breath plan §三 timing table).
  const breatheY = heartbeat
    ? ((heartbeat.headLevel ?? heartbeat.breathLevel ?? 0.42) - 0.42) * 3.2
    : Math.sin(timeSec * 1.38) * 1.5;
  const speechEnv = speechActivityEnvelope(openness, timeSec);
  // Smoothly calm whole-body sway while actively speaking so lips stay anchored & readable
  const speakSwayCalm = 1 - 0.36 * speechEnv;
  const speakTiltCalm = 1 - 0.44 * speechEnv;
  const speakMotionCalm = 1 - 0.58 * speechEnv;
  const speakTentacleCalm = 1 - 0.52 * speechEnv;
  const speakBounceCalm = 1 - 0.68 * speechEnv;
  const speechBobAmp = 0.18 + 0.14 * speechEnv;
  const speechBob = effIsLive
    ? speechBobAmp * 0.75 * (0.68 * Math.sin(timeSec * 1.75) + 0.32 * Math.sin(timeSec * 1.15))
    : Math.sin(timeSec * 1.05) * 0.35;
  const ambientSwayX =
    (Math.sin(timeSec * 0.72) * 2.9 + Math.sin(timeSec * 1.24 + 1.1) * 1.1) *
    0.72 *
    speakSwayCalm;
  const microTilt =
    (Math.sin(timeSec * 0.72 - 0.35) * 0.0085 +
      speechBobAmp * Math.sin(timeSec * 1.55 + 0.6) * 0.0018) *
    speakTiltCalm;

  const poseLeanX = effIsLive && gesture ? gesture.leanX : 0;
  const poseLeanY = effIsLive && gesture ? gesture.leanY : 0;
  const poseTilt = effIsLive && gesture ? gesture.tiltRad : 0;
  const poseScale = effIsLive && gesture ? gesture.poseScale : 1;

  let bodyFloatX = 0;
  let bodyFloatY = 0;
  let bodyFloatTilt = 0;
  let bodyScaleX = 1;
  let bodyScaleY = 1;
  if (effIsLive && bodyMotion?.enabled) {
    const bmGain = Math.max(0.25, Math.min(1.8, bodyMotion.intensity));
    if (bodyMotion.mode === 'tentacles') {
      bodyFloatX = Math.sin(timeSec * 1.1) * 4.2 * bmGain * speakTentacleCalm;
      bodyFloatY = Math.cos(timeSec * 1.45) * 3.6 * bmGain * speakTentacleCalm;
      bodyFloatTilt = Math.sin(timeSec * 0.9) * 0.022 * bmGain * speakTentacleCalm;
      const pulseScale = 1 + Math.sin(timeSec * 1.65) * 0.01 * bmGain * speakTentacleCalm;
      bodyScaleX = pulseScale;
      bodyScaleY = pulseScale;
    } else if (bodyMotion.mode === 'sway') {
      bodyFloatX = Math.sin(timeSec * 1.45) * 5.6 * bmGain * speakMotionCalm;
      bodyFloatY = 0; // Keep feet planted on the ground during left-right sway
      bodyFloatTilt = Math.sin(timeSec * 1.45) * 0.032 * bmGain * speakMotionCalm;
    } else {
      // Settle bounce gently during speech instead of shaking the mouth vertically
      bodyFloatY = -Math.abs(Math.sin(timeSec * 3.1)) * 4.8 * bmGain * speakBounceCalm;
      const squash = Math.sin(timeSec * 6.2) * 0.011 * bmGain * speakBounceCalm;
      bodyScaleX = 1 - squash;
      bodyScaleY = 1 + squash;
    }
  }

  const perspCfg = getMouthPerspectiveConfigFast(landmarks);
  const perspEnabled = perspCfg.enabled;
  const perspYawDeg = perspEnabled ? perspCfg.yawDeg : 0;
  const perspPitchDeg = perspEnabled ? perspCfg.pitchDeg : 0;
  const perspJawFollow = perspEnabled ? perspCfg.jawFollowChin : 0;
  const perspFarDampen = perspEnabled ? perspCfg.farSideDampen : 0;
  return { breatheY, speechBob, ambientSwayX, microTilt, poseLeanX, poseLeanY, poseTilt, poseScale, bodyFloatX, bodyFloatY, bodyFloatTilt, bodyScaleX, bodyScaleY, perspCfg, perspEnabled, perspYawDeg, perspPitchDeg, perspJawFollow, perspFarDampen };
}

export interface BodyTransformContext {
  height: number;
  landmarks: FaceLandmarks;
  isLive: boolean;
  bodyMotion: BodyMotionConfig | null | undefined;
  evaluatedAnimation: EvaluatedRigAnimation | null;
  avatarScale: number;
  avatarOffsetY: number;
  editingAnchors: boolean;
  ambientSwayX: number;
  bodyFloatTilt: number;
  bodyFloatX: number;
  microTilt: number;
  perspEnabled: boolean;
  perspYawDeg: number;
  poseLeanX: number;
  poseScale: number;
  poseTilt: number;
}

export interface BodyTransformResult {
  scale: number;
  offY: number;
  isMiniature: boolean;
  isMacroCloseUp: boolean;
  isBounceMode: boolean | undefined;
  footPivotY: number;
  animSpineY: number;
  totalSwayX: number;
  totalTilt: number;
  groundedShearX: number;
  effScale: number;
}

/** Avatar scale/offset and grounded-shear transform scalars. */
export function resolveBodyTransformScalars(frame: BodyTransformContext): BodyTransformResult {
  const { height, landmarks, isLive, bodyMotion, evaluatedAnimation, avatarScale, avatarOffsetY, editingAnchors, ambientSwayX, bodyFloatTilt, bodyFloatX, microTilt, perspEnabled, perspYawDeg, poseLeanX, poseScale, poseTilt } = frame;
  const scale = editingAnchors ? 1 : Math.max(0.35, Math.min(1.35, avatarScale));
  const offY = editingAnchors ? 0 : Math.max(-200, Math.min(200, avatarOffsetY));
  const isMiniature = !editingAnchors && scale < 0.999;
  const isMacroCloseUp = !editingAnchors && scale > 1.05;
  const isBounceMode = isLive && bodyMotion?.enabled && bodyMotion.mode === 'bounce';
  const eyeMidY =
    (landmarks.leftEye.y + landmarks.rightEye.y) * 0.5 * (height / 1000);
  const footPivotY = isMiniature
    ? height * 0.95
    : isMacroCloseUp
      ? eyeMidY
      : height * 0.97;
  const swaySpanY = Math.max(height * 0.45, footPivotY - eyeMidY);
  const animSpineX = evaluatedAnimation?.active ? evaluatedAnimation.spineLeanX : 0;
  const animSpineY = evaluatedAnimation?.active ? evaluatedAnimation.spineLeanY : 0;
  const animSpineTilt = evaluatedAnimation?.active ? evaluatedAnimation.spineTiltRad : 0;
  const animSpineScale = evaluatedAnimation?.active ? evaluatedAnimation.spineScale : 1.0;
  const perspBodyYawRad = perspEnabled ? (perspYawDeg * Math.PI) / 180 : 0;
  const perspBodySwayGain = perspEnabled ? 0.42 + 0.58 * Math.abs(Math.cos(perspBodyYawRad)) : 1;
  const perspBodySin = perspEnabled ? Math.sin(perspBodyYawRad) : 0;
  const rawBodySwayX = ambientSwayX + poseLeanX + bodyFloatX + animSpineX;
  const totalSwayX = rawBodySwayX * perspBodySwayGain;
  const totalTilt =
    microTilt +
    poseTilt +
    bodyFloatTilt +
    animSpineTilt +
    (perspEnabled ? rawBodySwayX * 0.0022 * perspBodySin : 0);
  const groundedShearX = Math.max(
    -0.06,
    Math.min(0.06, -(totalSwayX / swaySpanY + Math.tan(totalTilt) * 0.55))
  );
  const safeOverscan = isLive
    ? isMiniature
      ? 1.0
      : Math.max(1.055, isMacroCloseUp ? 1.055 : 1 + Math.abs(groundedShearX) * 1.08)
    : 1;
  const effScale = safeOverscan * poseScale * scale * animSpineScale;
  return { scale, offY, isMiniature, isMacroCloseUp, isBounceMode, footPivotY, animSpineY, totalSwayX, totalTilt, groundedShearX, effScale };
}
