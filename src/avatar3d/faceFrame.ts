// Shared face-frame mirroring for the 3D avatar panel.
//
// The user asked for the 3D face to move exactly like the portrait image:
// blinking eyes, talking mouth, brows, gaze, expression. The main stage
// render loop therefore publishes its full RenderFrameParams for every
// frame into a ref, and the 3D panel re-renders that same frame into the
// face texture — instead of the old simplified open/spread/round refs,
// which carried no blink, gaze, brow, tongue or expression state at all.
//
// Only the parts the 3D body itself now provides are neutralized so they
// are not applied twice: body sway/gesture/arm rig, backdrop, avatar
// scale/offset, the 2D head-sphere warp and the ocular head pose (the
// caller applies yaw/pitch/roll to the 3D head bone instead). Everything
// facial — mouth incl. tongue/lip-press/labiodental/edge anchors, blink
// and photo-blink, gaze, brows, expression, micro, blush, eyelid colours,
// dental/mouth-expressive configs — is the main stage's exact frame.
import type { RenderFrameParams } from '../player/api/lipSyncRenderer';
import type { OcularFrameState } from '../player/lib/ocularExpression';
import { testSpeechMouth } from './mouthDrive';

/** One main-stage frame, published by useStageRenderLoop each render. */
export type SharedFaceFrame = RenderFrameParams;

export interface FaceTextureTarget {
  ctx: CanvasRenderingContext2D;
  sourceCanvas: HTMLCanvasElement;
  width: number;
  height: number;
  landmarks: RenderFrameParams['landmarks'];
  mouthStyle: RenderFrameParams['mouthStyle'];
  timeSec: number;
}

/** Neutral ocular state, used when no shared frame / ocular exists yet. */
export function defaultOcular(): OcularFrameState {
  return {
    eyeState: 'eye-open',
    eyeBallX: 0, eyeBallY: 0, gazeXNorm: 0, gazeYNorm: 0,
    highlightX: 0, highlightY: 0, saccadeX: 0, saccadeY: 0,
    eyeLOpen: 1, eyeROpen: 1, eyeLSmile: 0, eyeRSmile: 0,
    browLY: 0, browRY: 0, blinkLeft: 0, blinkRight: 0,
    upperLidOpen: 0, lowerLidRaise: 0, outerSquint: 0,
    innerBrowLeft: 0, innerBrowRight: 0,
    browPeakLeft: 0, browPeakRight: 0, browTailLeft: 0, browTailRight: 0,
    browFurrow: 0, glabellaCrease: 0, procerusTension: 0, foreheadCrease: 0,
    headOffsetX: 0, headOffsetY: 0, headTiltRad: 0, headYaw: 0, headPitch: 0,
    AngleX: 0, AngleY: 0,
  } as OcularFrameState;
}

/**
 * Build the face-texture params mirroring the shared main-stage frame.
 * Never mutates the shared frame (its ocular/micro objects are scratch
 * reused by the stage loop next frame).
 */
export function mirrorFaceParams(
  shared: SharedFaceFrame | null,
  target: FaceTextureTarget,
): RenderFrameParams {
  const base: RenderFrameParams = shared ?? {
    ctx: target.ctx,
    sourceCanvas: target.sourceCanvas,
    width: target.width,
    height: target.height,
    landmarks: target.landmarks,
    mouthStyle: target.mouthStyle,
    openness: 0, spread: 0, roundness: 0,
    timeSec: target.timeSec,
    isLive: false,
    eyelidColorLeft: '#e8b48f', eyelidColorRight: '#e8b48f',
    ocular: defaultOcular(),
  };
  const ocular: OcularFrameState = {
    ...(base.ocular ?? defaultOcular()),
    // Head pose is applied to the 3D head bone by the caller.
    headYaw: 0, headPitch: 0, headTiltRad: 0,
    headOffsetX: 0, headOffsetY: 0, AngleX: 0, AngleY: 0,
  };
  return {
    ...base,
    ctx: target.ctx,
    width: target.width,
    height: target.height,
    // The 3D mesh is the head now; no second 2D head-sphere warp.
    landmarks: { ...base.landmarks, headSphere: undefined },
    ocular,
    // Body/backdrop/placement come from the 3D scene, not the portrait.
    heartbeat: null, heartbeatIntensity: 0,
    gesture: null, armRig: undefined, bodyMotion: null,
    bodyRig: null, bodySegCache: null,
    externalMotionDrive: null, evaluatedAnimation: null,
    avatarScale: 1, avatarOffsetY: 0,
    backdropMode: 'none', customBgImage: null, isolateSubjectCutout: false,
    mouseTargetPx: null, headTurnDebug: null,
    editingAnchors: false, previewSpeakingDeform: false,
    previewEyeCustomization: false, previewMaxEyelidClosure: false,
    showBodySkeletonOverlay: false, showMeshDeformOverlay: false,
    showBodyMuscleOverlay: false, activeBodyJointId: null, faceRigWire: null,
  };
}

/** Smooth 0→1→0 blink pulse over ~0.34s from `startSec`. */
export function blinkPulse(startSec: number, nowSec: number): number {
  const t = (nowSec - startSec) / 0.34;
  if (t < 0 || t >= 1) return 0;
  return Math.sin(t * Math.PI) ** 1.5;
}

export interface FaceDrive {
  /** In-panel 测试说话 until this time (mouth + blink + joy + gaze). */
  testUntil: number;
  /** Manual 张嘴 slider 0..1 (0 = off). */
  manualMouth: number;
  /** 眨眼 button press time, -1 = none. */
  blinkStart: number;
  /** 表情 button active until this time. */
  expressionUntil: number;
}

export const idleFaceDrive = (): FaceDrive => ({
  testUntil: 0, manualMouth: 0, blinkStart: -1, expressionUntil: 0,
});

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

/**
 * Overlay the in-panel test drives on mirrored params (mutates the copy
 * returned by mirrorFaceParams, never the shared frame). Returns the
 * status label describing who is driving the face right now.
 */
export function applyFaceDrive(
  params: RenderFrameParams,
  drive: FaceDrive,
  nowSec: number,
): string {
  const ocular = params.ocular ?? (params.ocular = defaultOcular());
  let label = params.isLive || params.openness > 0.02
    ? '与主图同步中（眨眼/口型/表情）'
    : '与主图同步中（点测试说话可预览）';

  if (drive.manualMouth > 0.01) {
    params.openness = drive.manualMouth;
    params.spread = 0.15;
    params.roundness = 0;
    label = '手动张嘴';
  }
  if (nowSec < drive.expressionUntil) {
    const env = clamp01((drive.expressionUntil - nowSec) / 0.4)
      * clamp01((nowSec - (drive.expressionUntil - 2.6)) / 0.3 + 1);
    params.expression = 'joy';
    params.emotionIntensity = 0.9;
    params.eyebrowRaise = Math.max(params.eyebrowRaise ?? 0, 0.45 * env);
    params.spread = Math.max(params.spread, 0.28 * env);
    ocular.eyeLSmile = Math.max(ocular.eyeLSmile, 0.8 * env);
    ocular.eyeRSmile = Math.max(ocular.eyeRSmile, 0.8 * env);
    ocular.browLY += 0.35 * env;
    ocular.browRY += 0.35 * env;
    params.isLive = true;
    label = '表情测试（开心·挑眉·笑眼）';
  }
  const blink = blinkPulse(drive.blinkStart, nowSec);
  if (blink > 0) {
    ocular.blinkLeft = Math.max(ocular.blinkLeft, blink);
    ocular.blinkRight = Math.max(ocular.blinkRight, blink);
    params.photoBlinkLeft = Math.max(params.photoBlinkLeft ?? 0, blink);
    params.photoBlinkRight = Math.max(params.photoBlinkRight ?? 0, blink);
    label = '眨眼测试';
  }
  if (nowSec < drive.testUntil) {
    const mouth = testSpeechMouth(nowSec);
    params.openness = mouth.openness;
    params.spread = mouth.spread;
    params.roundness = mouth.roundness;
    // Blink roughly every 2.2s, gaze sweeps, brows ride the phrases —
    // the whole face performs, not just the mouth.
    const cycle = (nowSec % 2.2) / 0.34;
    const testBlink = cycle < 1 ? Math.sin(cycle * Math.PI) ** 1.5 : 0;
    ocular.blinkLeft = Math.max(ocular.blinkLeft, testBlink);
    ocular.blinkRight = Math.max(ocular.blinkRight, testBlink);
    params.photoBlinkLeft = Math.max(params.photoBlinkLeft ?? 0, testBlink);
    params.photoBlinkRight = Math.max(params.photoBlinkRight ?? 0, testBlink);
    const gaze = Math.sin(nowSec * 1.1) * 0.35;
    ocular.eyeBallX = gaze;
    ocular.gazeXNorm = gaze;
    ocular.eyeBallY = Math.sin(nowSec * 0.7) * 0.15;
    ocular.gazeYNorm = -ocular.eyeBallY;
    params.expression = 'joy';
    params.emotionIntensity = 0.75;
    params.eyebrowRaise = 0.3 + 0.25 * Math.sin(nowSec * 2.3);
    ocular.eyeLSmile = Math.max(ocular.eyeLSmile, 0.55);
    ocular.eyeRSmile = Math.max(ocular.eyeRSmile, 0.55);
    params.isLive = true;
    label = '测试说话中（口型+眨眼+表情+眼神）';
  }
  return label;
}

/** Head pose (rad) the caller applies to the 3D head bone. */
export function sharedHeadPose(shared: SharedFaceFrame | null) {
  const o = shared?.ocular;
  const clamp = (v: number, m: number) => Math.max(-m, Math.min(m, v || 0));
  return {
    yaw: clamp(o?.headYaw ?? 0, 0.5),
    pitch: clamp(o?.headPitch ?? 0, 0.4),
    roll: clamp(o?.headTiltRad ?? 0, 0.35),
  };
}

/** In-panel head-turn drive (degrees for sliders, auto demo toggle). */
export interface HeadPoseDrive {
  yawDeg: number;
  pitchDeg: number;
  rollDeg: number;
  auto: boolean;
  autoStart: number;
}

export const idleHeadPoseDrive = (nowSec = 0): HeadPoseDrive => ({
  yawDeg: 0, pitchDeg: 0, rollDeg: 0, auto: true, autoStart: nowSec,
});

export interface ResolvedHeadPose { yaw: number; pitch: number; roll: number; source: string }

/**
 * Why the head sat frontal: the shared pose only moves while the main
 * stage is Live (non-Live neutral ocular headYaw/headPitch are 0), and
 * the panel had no turn drive of its own — opening the panel without
 * Live meant pose === 0 in both fit modes. Priority here: manual sliders
 * > main-stage Live pose (exact mirror) > auto demo sweep > shared.
 */
export function resolveHeadPose(
  shared: SharedFaceFrame | null,
  drive: HeadPoseDrive,
  nowSec: number,
): ResolvedHeadPose {
  const DEG = Math.PI / 180;
  if (Math.abs(drive.yawDeg) > 0.5 || Math.abs(drive.pitchDeg) > 0.5 || Math.abs(drive.rollDeg) > 0.5) {
    return {
      yaw: drive.yawDeg * DEG, pitch: drive.pitchDeg * DEG, roll: drive.rollDeg * DEG,
      source: '手动转头',
    };
  }
  const sharedPose = sharedHeadPose(shared);
  if (shared?.isLive) return { ...sharedPose, source: '与主图同步转头' };
  if (drive.auto) {
    const t = Math.max(0, nowSec - drive.autoStart);
    return {
      yaw: Math.sin(t * 0.9) * 0.34,
      pitch: Math.sin(t * 0.63 + 1.0) * 0.13,
      roll: Math.sin(t * 0.77 + 0.5) * 0.06,
      source: '自动转头演示',
    };
  }
  return { ...sharedPose, source: '与主图同步转头' };
}
