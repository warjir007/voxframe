// Per-frame setup: subject cutout, brow/ocular activation, heartbeat scalars.
// Moved verbatim from renderLipSyncFrame; behaviour unchanged.

import { DEFAULT_EYEBROW_CONFIG, getEyeMotionConfigFast, getEyebrowConfigFast, hasCustomEyeConfig } from '../../../core/anchorStorage';
import { computeDentalConfigHash } from '../../../core/dentalConfig';
import { computeOcularTargetsInto } from '../ocularExpression';
import { _renderOcularScratch } from './eye';
import { getSubjectCutoutData } from './portrait';
import type { AvatarExpression, BackdropMode, DentalArchConfig, EyebrowConfig, FaceLandmarks, GesturePoseState, HeartbeatState } from '../../../core/types';
import type { OcularFrameState } from '../ocularExpression';

export interface FrameSetupContext {
  outCtx: CanvasRenderingContext2D;
  sourceCanvas: HTMLCanvasElement;
  sourcePixels: Uint8ClampedArray | undefined;
  width: number;
  height: number;
  landmarks: FaceLandmarks;
  speechRate: number;
  timeSec: number;
  isLive: boolean;
  heartbeat: HeartbeatState | null | undefined;
  heartbeatIntensity: number;
  gesture: GesturePoseState | null | undefined;
  expression: AvatarExpression;
  ocular: OcularFrameState | null | undefined;
  eyebrowRaise: number;
  browLidCoupling: number;
  dentalConfig: DentalArchConfig | null;
  backdropMode: BackdropMode;
  editingAnchors: boolean;
  previewEyeCustomization: boolean;
  customBgImage: HTMLImageElement | null;
  isolateSubjectCutout: boolean;
  effEmotionIntensity: number;
  effIsLive: boolean;
  openness: number;
  suppressMotion: boolean;
}

export interface FrameSetupResult {
  size: number;
  rawSourceCanvas: HTMLCanvasElement;
  hasCustomBg: boolean;
  sourceCanvas: HTMLCanvasElement;
  sourcePixels: Uint8ClampedArray | undefined;
  allowEyeOverlay: boolean;
  browCfg: EyebrowConfig;
  hasCustomBrow: boolean;
  dentalHash: number;
  effExpression: AvatarExpression;
  effEyebrowRaise: number;
  effOcularInput: OcularFrameState | null | undefined;
  activeOcular: OcularFrameState | null;
  ctx: CanvasRenderingContext2D;
  hbActive: number;
  hbPulse: number;
  hbLub: number;
}

/** Clear the output, isolate the subject when needed, and resolve brow/ocular state. Returns the (possibly cutout-replaced) source canvas/pixels. */
export function prepareFrame(frame: FrameSetupContext): FrameSetupResult {
  const { outCtx, width, height, landmarks, speechRate, timeSec, isLive, heartbeat, heartbeatIntensity, gesture, expression, ocular, eyebrowRaise, browLidCoupling, dentalConfig, backdropMode, editingAnchors, previewEyeCustomization, customBgImage, isolateSubjectCutout, effEmotionIntensity, effIsLive, openness, suppressMotion } = frame;
  let { sourceCanvas, sourcePixels } = frame;
  const size = Math.min(width, height);
  outCtx.clearRect(0, 0, width, height);

  const rawSourceCanvas = sourceCanvas;
  const rawSourcePixels = sourcePixels;
  const hasCustomBg = Boolean(
    backdropMode !== 'transparent' &&
      customBgImage &&
      customBgImage.complete &&
      customBgImage.naturalWidth > 0
  );

  if ((backdropMode === 'transparent' || hasCustomBg) && isolateSubjectCutout && rawSourcePixels) {
    const cutout = getSubjectCutoutData(rawSourceCanvas, rawSourcePixels, width, height, landmarks);
    sourceCanvas = cutout.canvas;
    sourcePixels = cutout.pixels;
  }

  const allowEyeOverlay = !editingAnchors || isLive || Boolean(previewEyeCustomization);
  const browCfg = getEyebrowConfigFast(landmarks);
  const hasCustomBrow =
    browCfg.style !== 'original' ||
    browCfg.overlayMode !== 'warp' ||
    Boolean(browCfg.speechProsodyMotion) !== Boolean(DEFAULT_EYEBROW_CONFIG.speechProsodyMotion) ||
    Boolean(browCfg.subBrowMuscleDeform) ||
    Boolean(browCfg.foreheadWrinkles) ||
    Math.abs(browCfg.verticalOffset) > 0.005 ||
    Math.abs(browCfg.archHeight - DEFAULT_EYEBROW_CONFIG.archHeight) > 0.01 ||
    Math.abs(browCfg.tailSlope) > 0.005 ||
    Math.abs(browCfg.innerTilt) > 0.005 ||
    Math.abs(browCfg.lengthScale - 1.0) > 0.005 ||
    Math.abs(browCfg.thickness - 1.0) > 0.01 ||
    Math.abs(browCfg.deformationSensitivity - 1.0) > 0.01 ||
    Math.abs(browCfg.closureCoupling - DEFAULT_EYEBROW_CONFIG.closureCoupling) > 0.01 ||
    Math.abs((browCfg.glabellaTightness ?? 1.0) - (DEFAULT_EYEBROW_CONFIG.glabellaTightness ?? 1.0)) > 0.01 ||
    Math.abs((browCfg.periocularTension ?? 1.0) - (DEFAULT_EYEBROW_CONFIG.periocularTension ?? 1.0)) > 0.01;
  const shouldPreviewCustomEyes =
    Boolean(previewEyeCustomization) || hasCustomEyeConfig(landmarks) || hasCustomBrow;
  const dentalHash = computeDentalConfigHash(dentalConfig);
  const effExpression = suppressMotion ? 'neutral' : expression;
  const effEyebrowRaise = suppressMotion ? 0 : eyebrowRaise;
  const effOcularInput = suppressMotion ? undefined : ocular;
  const activeOcular =
    allowEyeOverlay &&
    (effIsLive ||
      effExpression !== 'neutral' ||
      Boolean(effOcularInput) ||
      shouldPreviewCustomEyes ||
      Math.abs(effEyebrowRaise) > 0.005)
      ? (effOcularInput ??
        computeOcularTargetsInto(
          {
            timeSec: suppressMotion ? 0 : timeSec,
            expression: effExpression,
            gesture: suppressMotion ? undefined : gesture,
            openness,
            speechRate,
            isLive: effIsLive,
            previewEmotionOnly: !effIsLive,
            eyebrowRaise: effEyebrowRaise,
            browLidCoupling: suppressMotion ? 0 : browLidCoupling,
            browSensitivity: suppressMotion ? 0 : browCfg.deformationSensitivity,
            speechProsodyMotion: suppressMotion ? false : Boolean(browCfg.speechProsodyMotion),
            emotionIntensity: effEmotionIntensity,
            eyeMotionConfig: getEyeMotionConfigFast(landmarks),
          },
          _renderOcularScratch
        ))
      : null;
  const ctx = outCtx;

  const hbActive = !editingAnchors && !suppressMotion && heartbeat ? Math.max(0, heartbeatIntensity) : 0;
  const hbPulse = hbActive > 0 && heartbeat ? heartbeat.pulse * hbActive : 0;
  const hbLub = hbActive > 0 && heartbeat ? heartbeat.lub * hbActive : 0;
  return { size, rawSourceCanvas, hasCustomBg, sourceCanvas, sourcePixels, allowEyeOverlay, browCfg, hasCustomBrow, dentalHash, effExpression, effEyebrowRaise, effOcularInput, activeOcular, ctx, hbActive, hbPulse, hbLub };
}
