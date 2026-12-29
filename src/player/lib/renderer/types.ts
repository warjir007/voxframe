// Renderer public/internal type contracts (ports between renderer modules).
// Split from lipSyncRenderer.ts (behaviour-preserving modularization).
import { AvatarExpression, AvatarVfxMode, BackdropMode, BodyMotionConfig, BodyRigState, DentalArchConfig, EvaluatedRigAnimation, ExternalMotionDriveFrame, FaceLandmarks, GesturePoseState, GlassesFrameConfig, HeartbeatState, MouthExpressiveConfig, MouthStyle, Point2D } from '../../../core/types';
import { EyeMaskBezier, resolveFullLandmarks } from '../../../core/anchorStorage';
import { BodySegRigCache } from '../bodyRigEngine';
import { OcularFrameState } from '../ocularExpression';
import type { FaceRigDeformState, FaceRigMesh } from '../faceRigMesh';
import type { TongueArticulation } from '../../../core/phoneme/types';

export type { TongueArticulation };

export interface SideArmPart {
  boxX: number;
  boxY: number;
  boxW: number;
  boxH: number;
  pivotX: number; // shoulder pivot in global canvas px
  pivotY: number;
  isLeft: boolean;
  bgPatchCanvas: HTMLCanvasElement;
  isTransparentBg?: boolean;
  armCutoutCanvas: HTMLCanvasElement;
}

export interface ArmGestureRig {
  left?: SideArmPart;
  right?: SideArmPart;
}

export interface PreparedPortrait {
  buffer: HTMLCanvasElement;
  pixels: Uint8ClampedArray;
  eyelidColorLeft: string;
  eyelidColorRight: string;
  skinLuminance: number;
  armRig?: ArmGestureRig;
  sourceWidth: number;
  sourceHeight: number;
  crop: { sx: number; sy: number; sw: number; sh: number };
  sourceImage?: HTMLImageElement;
}

export interface RenderFrameParams {
  ctx: CanvasRenderingContext2D;
  sourceCanvas: HTMLCanvasElement;
  sourcePixels?: Uint8ClampedArray;
  width: number;
  height: number;
  landmarks: FaceLandmarks;
  mouthStyle: MouthStyle;
  openness: number;          // 0..1
  spread: number;            // -0.25..0.4
  roundness?: number;        // 0..1
  tongueLift?: number;       // 0..1 anterior tongue tip elevation toward alveolar ridge/palate
  tongueCurl?: number;       // 0..1 retroflex backward curl (zh/ch/sh/r/er)
  tongueBlade?: number;      // 0..1 palatal dorsal/blade arch (j/q/x/i/y)
  tongueProtrusion?: number; // 0..1 gentle interdental tip forward (th only; 0 otherwise)
  jawTeethGap?: number;      // 0..1 vertical teeth separation (phoneme teethGap; distinct from spacing teethGap below)
  tongueBack?: number;       // 0..1 tongue-root raise (g/k/h/-ng/u)
  tongue?: TongueArticulation; // four-point tongue model (groove/lateral/bodyFront/tipFront)
  lipPress?: number;         // 0..1 bilabial lip closure compression (b/p/m)
  labiodental?: number;      // 0..1 lower-lip-to-upper-incisor tuck (f/v)
  speechRate?: number;       // 0.65..1.85 instantaneous syllable tempo (1.0 = normal)
  peakHz?: number;           // Instantaneous vocal spectral pitch/resonance Hz (drives throat/pitch coupling)
  timeSec: number;
  isLive: boolean;
  eyelidColorLeft: string;
  eyelidColorRight: string;
  skinLuminance?: number;
  heartbeat?: HeartbeatState | null;
  heartbeatIntensity?: number;
  gesture?: GesturePoseState | null;
  armRig?: ArmGestureRig;
  expression?: AvatarExpression;
  bodyMotion?: BodyMotionConfig | null;
  ocular?: OcularFrameState | null;
  eyebrowRaise?: number; // -1..1 manual override for brow height (-1 = deep furrow, 0 = auto, +1 = high lift)
  browLidCoupling?: number; // 0..2.0 eyebrow-eyelid muscle linkage multiplier (1.0 = natural)
  teethBalance?: number; // 0.8..1.2 balance ratio between upper and lower teeth
  teethGap?: number; // 0.0..3.0 interdental gap multiplier (1.0 = natural spacing)
  dentalConfig?: DentalArchConfig | null; // Optional per-tooth layout & tooth type definitions (fang/normal/round/etc.)
  mouthExpressiveConfig?: MouthExpressiveConfig | null; // Dedicated tuning for Big Laugh and O-Pucker mouth shapes
  mouthResponse?: number; // 0.5..2.5 jaw/lip responsiveness multiplier (1.0 = default)
  mouthDamping?: number; // 0..1 anti-jitter corner & envelope damping (0.35 = default)
  vfxMode?: AvatarVfxMode;
  bodyRig?: BodyRigState | null;
  bodySegCache?: BodySegRigCache | null;
  externalMotionDrive?: ExternalMotionDriveFrame | null;
  evaluatedAnimation?: EvaluatedRigAnimation | null;
  showBodySkeletonOverlay?: boolean;
  isPrecomputedTimeline?: boolean;
  temporalFilterApplied?: boolean;
  avatarScale?: number; // 0.35..1.30 character scale (e.g. 0.65 for dwarf/chibi, 0.45 for pocket mini)
  avatarOffsetY?: number; // -200..200 px vertical offset
  backdropMode?: BackdropMode; // default 'ambient-blur'
  mouseTargetPx?: { x: number; y: number } | null;
  editingAnchors?: boolean;
  previewSpeakingDeform?: boolean;
  previewEyeCustomization?: boolean;
  previewMaxEyelidClosure?: boolean;
  emotionIntensity?: number;
  /** Emotion-engine mouth-corner tint -1..1 (additive, closure-safe). */
  emotionCorner?: number;
  /** Mouth-corner micro-expressions L/R + nasolabial (registry pipeline). */
  micro?: import('../emotion/microExpression').MicroParams | null;
  /** Choreography blush 0..1 (curious-shy plan §4). */
  blush?: number;
  blushAnimeLines?: boolean;
  customBgImage?: HTMLImageElement | null;
  isolateSubjectCutout?: boolean;
  headTurnDebug?: { yaw: number; pitch: number; rollRad: number; hairSway?: number } | null;
  showMeshDeformOverlay?: boolean;
  showBodyMuscleOverlay?: boolean;
  activeBodyJointId?: string | null;
  faceRigWire?: { mesh: FaceRigMesh; state: FaceRigDeformState } | null; // optional unified full-face rig wire overlay (visual-only)
  closedEyeCanvas?: HTMLCanvasElement | null; // same-framing photo with eyes fully closed (photo blink)
  photoBlinkLeft?: number; // 0..1 closure driving the closed-eye photo crossfade
  photoBlinkRight?: number;
  /** Skip body, backdrop, and 3D head-sphere passes; draw only neutral-space facial stages inside the face dirty rect. */
  faceOnly?: boolean;
  /** Optional scratch rect populated with the refreshed face dirty rect when faceOnly is true. */
  faceOnlyRect?: { x: number; y: number; w: number; h: number } | null;
}

export interface GlassesProtectMaskCache {
  cfgRef: GlassesFrameConfig | null;
  width: number;
  height: number;
  size: number;
  paintedVer: number;
  version: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  lut: Uint8Array;
}

export interface EyeSpriteCacheEntry {
  lidCanvas: HTMLCanvasElement;
  lidCtx: CanvasRenderingContext2D | null;
  scleraCanvas: HTMLCanvasElement;
  scleraCtx: CanvasRenderingContext2D | null;
  scleraValid: boolean;
  scleraSize: number;
  scleraQR: number;
  scleraQSpan: number;
  hasCustomSclera: boolean;
  scleraR: number;
  scleraG: number;
  scleraB: number;
  coverCanvas: HTMLCanvasElement;
  coverCtx: CanvasRenderingContext2D | null;
  coverValid: boolean;
  coverSize: number;
  coverQRad: number;
  coverQRy: number;
  coverQTilt: number;
  coverEr: number;
  coverEg: number;
  coverEb: number;
  irisCanvas: HTMLCanvasElement;
  irisCtx: CanvasRenderingContext2D | null;
  irisSize: number;
  irisHalf: number;
  irisValid: boolean;
  irisQRad: number;
  irisQPupil: number;
  irisQHi: number;
  irisQCatch: number;
  irisEyeStyle: string;
  irisR: number;
  irisG: number;
  irisB: number;
  maskBez: EyeMaskBezier;
  hasCustomContour: boolean;
  contourCount: number;
  contourUpperCount: number;
  qContourHash: number;
  contourX: Float32Array;
  contourY: Float32Array;
  size: number;
  halfSize: number;
  lidValid: boolean;
  qR: number;
  qClosure: number;
  qBrowShadow: number;
  qLidShadow: number;
  hasCustomLidColor: boolean;
  er: number;
  eg: number;
  eb: number;
  mWidthScale: number;
  mHeightScale: number;
  mUpperArch: number;
  mUpperPeakX: number;
  mLowerArch: number;
  mLowerPeakX: number;
  mTiltDeg: number;
  mInnerLift: number;
  mOuterLift: number;
  mFeather: number;
  occEnabled: boolean;
  occSide: 'inner' | 'outer';
  occQInset: number;
  occQAngle: number;
  occQCurv: number;
  lashEnabled: boolean;
  lashStyle: string;
  qLashLen: number;
  qLashDens: number;
  qLashThick: number;
  qLashCurl: number;
  qLashFlare: number;
  lashLower: boolean;
  qLashLowerLen: number;
  lashR: number;
  lashG: number;
  lashB: number;
  qLashOpac: number;
  perioCanvas: HTMLCanvasElement;
  perioCtx: CanvasRenderingContext2D | null;
  perioImageData: ImageData | null;
  perioU32: Uint32Array | null;
  perioValid: boolean;
  perioHasPixels: boolean;
  perioSourceRef: Uint8ClampedArray | null;
  perioSize: number;
  perioQSquint: number;
  perioQLowerLid: number;
  perioQProcerus: number;
  perioQTension: number;
  perioQEyeR: number;
  perioQCx: number;
  perioQCy: number;
  perioGlassesVer: number;
  perioMouthStyle: string;
  perioDrawMinX: number;
  perioDrawMinY: number;
  perioDrawW: number;
  perioDrawH: number;
  nativeLidCanvas: HTMLCanvasElement;
  nativeLidCtx: CanvasRenderingContext2D | null;
  nativeLidImageData: ImageData | null;
  nativeValid: boolean;
  nativeHasPixels: boolean;
  nativeSourceRef: Uint8ClampedArray | null;
  nativeQClosure: number;
  nativeQLowerLid: number;
  nativeQLookX: number;
  nativeQLookY: number;
  nativeQHash: number;
  nativeGlassesVer: number;
  nativeIrisMaskVer: number;
  nativeDrawMinX: number;
  nativeDrawMinY: number;
  nativeDrawW: number;
  nativeDrawH: number;
}

export interface BrowSpriteCacheEntry {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D | null;
  imageData: ImageData | null;
  u32: Uint32Array | null;
  valid: boolean;
  sourcePixelsRef: Uint8ClampedArray | null;
  roiX: number;
  roiY: number;
  roiW: number;
  roiH: number;
  qInX: number;
  qInY: number;
  qPkX: number;
  qPkY: number;
  qTlX: number;
  qTlY: number;
  qSplitX: number;
  qExtraHash: number;
  qDInnerY: number;
  qDPeakY: number;
  qDTailY: number;
  qPinchPx: number;
  qFurrow: number;
  qEyeR: number;
  qEyeTopY: number;
  glassesVer: number;
  overlayMode: string;
  browStyle: string;
  browColor: string;
  qBrowThick: number;
  qBrowOpac: number;
  subBrowMuscleDeform: boolean;
  isNativeLid: boolean;
  qHidTopY: number;
  hasPixels: boolean;
  drawPxMin: number;
  drawPyMin: number;
  drawW: number;
  drawH: number;
}

export interface ForeheadWrinkleCacheEntry {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D | null;
  valid: boolean;
  sourcePixelsRef: Uint8ClampedArray | null;
  roiX: number;
  roiY: number;
  roiW: number;
  roiH: number;
  qForehead: number;
  qGlabella: number;
  qAsym: number;
  qLiftL: number;
  qLiftR: number;
  qEyeR: number;
  qHideGlabella: number;
  glassesVer: number;
  hasPixels: boolean;
}

export interface GlabellaSpriteCacheEntry {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D | null;
  imageData: ImageData | null;
  u32: Uint32Array | null;
  valid: boolean;
  sourcePixelsRef: Uint8ClampedArray | null;
  roiX: number;
  roiY: number;
  roiW: number;
  roiH: number;
  qInMidX: number;
  qInMidY: number;
  qNasalY: number;
  qBrowGap: number;
  qEyeGap: number;
  qEyeR: number;
  qCorrugator: number;
  qProcerus: number;
  qTightness: number;
  mouthStyle: string;
  glassesVer: number;
  hasPixels: boolean;
  drawPxMin: number;
  drawPyMin: number;
  drawW: number;
  drawH: number;
}

export interface MeshBrowLiveState {
  active: boolean;
  bInX: number;
  bInY: number;
  bPkX: number;
  bPkY: number;
  bTlX: number;
  bTlY: number;
  effDInnerY: number;
  effDPeakY: number;
  effDTailY: number;
  inwardSign: number;
  pinchPx: number;
  lidGuardY: number;
  safeFloorY: number;
  eyeRadiusPx: number;
  sortedCount: number;
  sortX: Float32Array;
  sortY: Float32Array;
  sortDy: Float32Array;
  sortProj: Float32Array;
}

// Cached mouth geometry + static cheek lattice weights (keyed by landmarks + size + mouthStyle)
export interface CachedMouthGeometry {
  landmarksRef: FaceLandmarks;
  size: number;
  mouthStyle: MouthStyle;
  ulX: number;
  ulY: number;
  llX: number;
  llY: number;
  mlX: number;
  mlY: number;
  uiX?: number;
  uiY?: number;
  liX?: number;
  liY?: number;
  leX: number;
  reX: number;
  chinX: number;
  chinY: number;
  chinJawLeftX?: number;
  chinJawLeftY?: number;
  chinLeftX?: number;
  chinLeftY?: number;
  chinRightX?: number;
  chinRightY?: number;
  chinJawRightX?: number;
  chinJawRightY?: number;
  throatX?: number;
  throatY?: number;
  upperLipExtraRef?: Point2D[];
  lowerLipExtraRef?: Point2D[];
  upperExtraLen: number;
  lowerExtraLen: number;
  upperInnerExtraRef?: Point2D[];
  lowerInnerExtraRef?: Point2D[];
  upperInnerExtraLen: number;
  lowerInnerExtraLen: number;
  version: number;
  fullLm: ReturnType<typeof resolveFullLandmarks>;
  ml: { x: number; y: number };
  mr: { x: number; y: number };
  ul: { x: number; y: number };
  ll: { x: number; y: number };
  chin: { x: number; y: number };
  throat: { x: number; y: number };
  le: { x: number; y: number };
  re: { x: number; y: number };
  leInner: { x: number; y: number };
  leOuter: { x: number; y: number };
  leTop: { x: number; y: number };
  leBot: { x: number; y: number };
  lb: { x: number; y: number };
  reInner: { x: number; y: number };
  reOuter: { x: number; y: number };
  reTop: { x: number; y: number };
  reBot: { x: number; y: number };
  rb: { x: number; y: number };
  mouthCenterX: number;
  mouthCenterY: number;
  mouthWidth: number;
  halfW: number;
  chinSpan: number;
  theta: number;
  cosT: number;
  sinT: number;
  restHalfGap: number;
  eyeSpan: number;
  lowerEyeClearanceV: number;
  cheekTopReach: number;
  cheekHalfWBase: number;
  chinHalfSpanU: number;
  inv2ChinHalfSpanU: number;
  chinMaxRestV: number;
  submentalTaperSpan: number;
  chinFloorEndPre: number;
  maxJawDrop: number;
  uLeft: number;
  uRight: number;
  localSpan: number;
  uMidTop: number;
  uMidBot: number;
  spanTopL: number;
  spanTopR: number;
  powTopL: number;
  powTopR: number;
  spanBotL: number;
  spanBotR: number;
  powBotL: number;
  powBotR: number;
  topSideLiftL: number;
  topSideLiftR: number;
  botSideDropL: number;
  botSideDropR: number;
  cupidBase: number;
  restMidCenterV: number;
  chinLocalV: number;
  cheekWNaso: Float32Array;
  cheekWMalar: Float32Array;
  cheekWBuccal: Float32Array;
  cheekWJaw: Float32Array;
  cheekSideSign: Int8Array;
  cheekPin: Float32Array;
  cheekWNorm: Float32Array;
  cheekLatCheekW: number;
  cheekSpanU: number;
  cheekSpanV: number;
  lastArchVersion: number;
  lastArchRoundness: number;
  lastArchRingBoost: number;
  lastArchLaughWeight: number;
  lastArchSideMix: number;
  lastArchOpenness: number;
  lastArchSpread: number;
  lastArchLabio: number;
  lastArchPress: number;
  perspEnabled: boolean;
  perspYawDeg: number;
  perspPitchDeg: number;
  perspJawFollow: number;
  perspFarDampen: number;
  perspPivotU: number;
  jawShearSlope: number;
  farSideSign: number;
  sideProfileMix: number;
  autoEstYawDeg: number;
}

export interface MouthTemporalBuffer {
  head: number;
  count: number;
  lastTimeSec: number;
  hfEnergy: number;
  times: Float64Array;
  samples: Float64Array;
  filtered: Float64Array;
  velocities: Float64Array;
  lastCheekTimeSec: number;
  cheekOpen: number;
  cheekSpread: number;
  cheekRound: number;
  cheekCornerLift: number;
  cheekLabioPress: number;
  cheekSmileGate: number;
}

export interface LocalPt {
  u: number;
  v: number;
}

export interface CachedHeadRigidHull {
  width: number;
  height: number;
  qHeadCx: number;
  qEyeMidY: number;
  qChinY: number;
  qEyeSpan: number;
  qMouthW: number;
  qPerspSin: number;
  polyHash: number;
  leftInner: Float32Array;
  leftOuter: Float32Array;
  rightInner: Float32Array;
  rightOuter: Float32Array;
  jawBottomY: Float32Array;
  crownTopY: Float32Array;
  maxLeftOuter: number;
  maxRightOuter: number;
  maxNeckBotY: number;
}

/**
 * Draws a 3D-arc-projected upper dental arch in local mouth (u, v) coordinates.
 * Uses cylindrical horseshoe coordinates (X = R*sin(phi), Z = R_z*(1-cos(phi))) with
 * perspective foreshortening, cosine-law buccal depth lighting, and scalloped 3D gingiva.
 */
export type AnatomicalToothRole = 'central' | 'lateral' | 'canine' | 'premolar';
