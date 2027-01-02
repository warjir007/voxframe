// Saved profiles, gesture, body rig, layering and motion types — split from core/types.ts by domain.
import type { SubjectType, MouthStyle, VoiceOption, Point2D, EyebrowConfig, EyeMotionConfig, GlassesFrameConfig } from './eye';
import type { FaceLandmarks, FaceAnalysisResult } from './landmarks';
import type { DefaultLanguage, AvatarExpression, EmotionOcularConfigMap } from './session';
import type { DentalArchConfig, MouthPerspectiveConfig, MouthExpressiveConfig, VoiceTimbreProfile } from './oral';

export interface SavedAnchorConfig {
  id: string;
  name: string;
  presetId: string;
  savedPortraitId?: string;
  subjectType?: SubjectType;
  speciesOrLabel: string;
  mouthStyle: MouthStyle;
  landmarks: FaceLandmarks;
  sensitivity?: number;
  verticalSensitivity?: number;
  horizontalSensitivity?: number;
  smoothing?: number;
  mouthResponse?: number;
  mouthDamping?: number;
  teethBalance?: number;
  teethGap?: number;
  dentalConfig?: DentalArchConfig;
  mouthExpressiveConfig?: MouthExpressiveConfig;
  mouthPerspective?: MouthPerspectiveConfig;
  visualLeadFrames?: number;
  eyebrowRaise?: number;
  browLidCoupling?: number;
  eyebrowConfig?: EyebrowConfig;
  eyeMotionConfig?: EyeMotionConfig;
  glassesConfig?: GlassesFrameConfig;
  emotionOcularMap?: EmotionOcularConfigMap;
  emotionTransitionMs?: number;
  autoExpression?: boolean;
  avatarExpression?: AvatarExpression;
  avatarEmotionIntensity?: number;
  vfxMode?: AvatarVfxMode;
  defaultLanguage?: DefaultLanguage;
  ttsVoice?: VoiceOption;
  ttsStyle?: string;
  browserPitch?: number;
  browserRate?: number;
  voiceTimbre?: VoiceTimbreProfile;
  heartbeatEnabled?: boolean;
  heartbeatBpm?: number;
  gesturesEnabled?: boolean;
  gestureIntensity?: number;
  bodyMotionEnabled?: boolean;
  bodyMotionMode?: BodyMotionMode;
  bodyMotionIntensity?: number;
  subtitlesEnabled?: boolean;
  subtitleStyle?: 'classic' | 'cinema' | 'minimal';
  bodyRig?: BodyRigState;
  animations?: RigAnimationClip[];
  activeAnimationId?: string | null;
  avatarScale?: number; // 0.35..1.30, e.g. 0.65 for dwarf/chibi
  avatarOffsetY?: number; // -200..200 px vertical offset
  backdropMode?: BackdropMode;
  customStageBgUrl?: string | null;
  isolateSubjectCutout?: boolean;
  /** Parameter-registry tuning overrides belonging to this profile. */
  paramTuning?: Record<string, number>;
  speechPlaybackSpeed?: number;
  thumbnailDataUrl?: string;
  updatedAt: number;
}

export type GestureIntent =
  | 'neutral'
  | 'greeting'
  | 'question'
  | 'emphasis'
  | 'thinking'
  | 'gratitude'
  | 'negation'
  | 'enumeration'
  | 'pointing'
  | 'invitation'
  | 'size-degree'
  | 'excitement'
  | 'calm';

export interface HandKeypoints21 {
  wrist: Point2D;
  thumbMcp: Point2D;
  thumbPip: Point2D;
  thumbDip: Point2D;
  thumbTip: Point2D;
  indexMcp: Point2D;
  indexPip: Point2D;
  indexDip: Point2D;
  indexTip: Point2D;
  middleMcp: Point2D;
  middlePip: Point2D;
  middleDip: Point2D;
  middleTip: Point2D;
  ringMcp: Point2D;
  ringPip: Point2D;
  ringDip: Point2D;
  ringTip: Point2D;
  pinkyMcp: Point2D;
  pinkyPip: Point2D;
  pinkyDip: Point2D;
  pinkyTip: Point2D;
}

export type HandPoseClass =
  | 'open-palm'
  | 'fist'
  | 'pointing'
  | 'counting'
  | 'palm-up'
  | 'waving'
  | 'chin-touch'
  | 'pinch'
  | 'victory'
  | 'thumbs-up'
  | 'ok'
  | 'rock'
  | 'gun'
  | 'spread'
  | 'neutral';

export type FingerGroup = 'thumb' | 'index' | 'middle' | 'ring' | 'pinky';

export interface FingerCurls {
  thumb: number;  // 0=extended, 1=curled
  index: number;
  middle: number;
  ring: number;
  pinky: number;
}

export interface FingerJointAnglesDeg {
  mcp: number; // Joint 1 rotation θ₁ in degrees (-90..120)
  pip: number; // Joint 2 rotation θ₂ in degrees (-90..135)
  dip: number; // Joint 3 rotation θ₃ in degrees (-90..110)
}

export interface HandJointAnglesDeg {
  thumb: FingerJointAnglesDeg;
  index: FingerJointAnglesDeg;
  middle: FingerJointAnglesDeg;
  ring: FingerJointAnglesDeg;
  pinky: FingerJointAnglesDeg;
}

export interface ArmSkeletonState {
  shoulder: Point2D;
  armpit?: Point2D; // Optional custom armpit crease anchor (0..1000) defining torso protection boundary
  armpitFront?: Point2D; // Optional anterior armpit / chest fold anchor
  armpitBack?: Point2D; // Optional posterior armpit / back fold anchor
  upperArmEdge?: Point2D; // Optional upper shoulder-root edge anchor (0..1000) protecting neck/shoulder-slope pixels from waving arms
  elbow: Point2D;
  wrist: Point2D;
  palmCenter?: Point2D;
  upperArmWidth?: number; // Normalized 0..1000 capsule radius
  forearmWidth?: number;
  handRadius?: number;
  sleeveLengthRatio?: number; // 0..1 along shoulder->wrist
  handedness: 'left' | 'right';
  poseClass: HandPoseClass;
  confidence: number; // 0..1
  visible: boolean;
  occludedBy?: 'none' | 'torso' | 'desk' | 'clothing' | 'crossed-hand';
  /** Number of active digits/claws for characters/animals that do not have 5 fingers (0..5; defaults to 5) */
  fingerCount?: number;
  /** Per-digit toggle controlling which finger sub-meshes and bones are active */
  enabledFingers?: Partial<Record<FingerGroup, boolean>>;
  handKeypoints?: HandKeypoints21;
  fingerCurls?: FingerCurls;
  fingerJointAngles?: HandJointAnglesDeg;
  zLayer?: 'front-of-torso' | 'behind-torso';
}

export interface LegSkeletonState {
  hip: Point2D;
  knee: Point2D;
  ankle: Point2D;
  footCenter?: Point2D;
  thighWidth?: number;  // 0..1000 capsule radius
  shinWidth?: number;
  footRadius?: number;
  side: 'left' | 'right';
  confidence: number;
  visible: boolean;
  zLayer: 'front-of-torso' | 'behind-torso';
}

export interface BodyRigAnchors {
  neck: Point2D;
  chestCenter: Point2D;
  pelvis: Point2D;
  leftArm: ArmSkeletonState;
  rightArm: ArmSkeletonState;
  leftLeg?: LegSkeletonState;
  rightLeg?: LegSkeletonState;
}

export type BodyRigBindingMode = 'unified-mesh' | 'hierarchical-child-of' | 'rig-v2' | 'layered-rigid';

/** Layered rigid arm prototype data (single arm; plan section 4). */
export interface ArmLayersData {
  /** 2 = forearm-only rigid (below elbow); absent/1 = legacy layered prototype. */
  version?: 1 | 2;
  side: 'left' | 'right';
  /** v2: user-set safe elbow range, flexion degrees (initial -15..+30). */
  safeRange?: [number, number];
  /** v2: soft elbow strip instead of plain cap (only if cap bumps). */
  softStrip?: boolean;
  /** v2: one-colour paint strokes (0..1000 space) refining forearm mask. */
  paintStrokes?: Array<{ x: number; y: number; r: number; mode: 'add' | 'erase' }>;
  /** v2: user accepted the auto swing preview. */
  accepted?: boolean;
  joints: { s: Point2D; e: Point2D; w: Point2D };
  parts: Array<{ id: 'upper' | 'fore' | 'hand'; png: string; x: number; y: number }>;
  /** Uploaded body patch data URL; empty = local simple inpaint patch. */
  bodyPatch: string;
  limits: { shoulder: [number, number]; elbow: [number, number]; wrist: [number, number] };
}

/** Dedicated person-layering module data (pre-rigging preparation).
 * Coordinates are 0..1000 square-portrait space. Masks are small square
 * PNG alpha data URLs (white = inside layer); paint strokes refine them
 * without rebaking, so undo/redo and export stay cheap. */
export type PersonLayerId =
  | 'background' | 'leftLeg' | 'rightLeg'
  | 'leftUpperArm' | 'rightUpperArm' | 'torso'
  | 'leftForearm' | 'rightForearm' | 'leftHand' | 'rightHand'
  | 'head' | 'hair';

export interface PersonLayer {
  id: PersonLayerId;
  label: string;
  visible: boolean;
  opacity: number; // 0..1
  /** Back-to-front stacking order; lower draws first. */
  order: number;
  maskDataUrl?: string;
  /** Fraction of the frame covered by the mask, 0..1 (diagnostic). */
  coverage?: number;
  paintStrokes?: Array<{ x: number; y: number; r: number; mode: 'add' | 'erase' }>;
}

export interface PersonLayerPackage {
  version: 1;
  createdAt: number;
  updatedAt: number;
  source: 'mediapipe' | 'geometric' | 'import' | 'manual' | 'grid';
  /** Which detectors actually contributed, e.g. ['segmentation','pose','face']. */
  detectors?: string[];
  joints: Record<string, Point2D>;
  layers: PersonLayer[];
  /** Person-removed background fill (JPEG data URL); empty = not generated. */
  backgroundFillDataUrl?: string;
  /** True after the user handed the package to the rigging wizard. */
  readyForRigging?: boolean;
}

export interface BodyRigState {
  detected: boolean;
  hasVisibleArms: boolean;
  source: 'gemini-vision' | 'geometric-fallback' | 'manual';
  overallConfidence: number;
  anchors: BodyRigAnchors;
  skinningBlendWidth: number; // 0.1..0.5 soft joint transition factor
  ikEnabled: boolean;
  bindingMode?: BodyRigBindingMode; // 'unified-mesh' (merged mesh with continuous LBS) | 'hierarchical-child-of' (Child Of constraint to spine/chest with seamless joint caps)
  childOfSpineWeight?: number; // 0..1 constraint strength to spine/chest bone (default 1.0)
  customSkinningWeights?: {
    shoulderAnchorFalloff?: number; // 0.05..0.60
    elbowFalloff?: number;          // 0.10..0.70
    wristFalloff?: number;          // 0.10..0.70
    torsoRootBlend?: number;        // 0.00..1.00
  };
  partVisibility: {
    leftArm: boolean;
    rightArm: boolean;
    leftHand: boolean;
    rightHand: boolean;
  };
  /** RigV2 upgrade data; absent = legacy path. Rollback = bindingMode back to unified-mesh. */
  rigV2?: {
    version: 2;
    joints: Record<string, { x: number; y: number }>;
    partMaskDataUrl: string;
    weightOverrideDataUrl?: string;
    weightOverrides?: Array<{ x: number; y: number; radius: number; mode: 'arm' | 'torso' | 'softer' | 'stiffer'; strength: number }>;
    limits: Record<string, [number, number]>;
  };
  ikTargets?: {
    leftWrist?: Point2D;
    rightWrist?: Point2D;
  };
  /** Layered rigid prototype config; active when bindingMode='layered-rigid'. */
  armLayers?: ArmLayersData;
  /** Person layer package from the dedicated layering module (pre-rigging). */
  layerPackage?: PersonLayerPackage;
}

export interface RigAnimationArmKeyframe {
  wristOffset?: Point2D; // Relative offset in 0..1000 canvas units from rest wrist
  wristPos?: Point2D;    // Optional absolute 0..1000 canvas target wrist coordinate
  shoulderLift?: number; // Upward shoulder lift in 0..1000 units (-25..45)
  wristWaveDeg?: number; // Wrist rotation flick in degrees (-45..45)
  poseClass?: HandPoseClass;
  fingerCurls?: Partial<FingerCurls>;
  fingerJointAngles?: Partial<HandJointAnglesDeg>;
  zLayer?: 'front-of-torso' | 'behind-torso';
}

export interface RigAnimationKeyframe {
  t: number; // Normalized clip progress 0..1
  spine?: {
    leanX?: number;   // Horizontal chest/torso sway in px (-45..45)
    leanY?: number;   // Vertical bounce/nod/bow in px (-45..45)
    tiltDeg?: number; // Torso/spine lean angle in degrees (-18..18)
    scale?: number;   // Breathing / lean-in scale (0.90..1.12)
  };
  head?: {
    yaw?: number;     // -0.75..0.75 turn
    pitch?: number;   // -0.75..0.75 nod up/down
    rollDeg?: number; // -15..15 head tilt degrees
  };
  leftArm?: RigAnimationArmKeyframe;
  rightArm?: RigAnimationArmKeyframe;
  browLift?: number;        // -0.5..1.0 subtle brow raise
  bodyMotionPulse?: number; // 0..2.0 multiplier for subtle organic sway/limb wave
}

export type RigAnimationCategory =
  | 'idle'
  | 'greeting'
  | 'action'
  | 'emotion'
  | 'dance'
  | 'combat'
  | 'custom';

export interface RigAnimationClip {
  id: string;
  name: string;
  category?: RigAnimationCategory;
  description?: string;
  durationSec: number; // 0.6..12
  loop: boolean;
  keyframes: RigAnimationKeyframe[];
}

export interface EvaluatedRigAnimation {
  active: boolean;
  clipId: string;
  spineLeanX: number;
  spineLeanY: number;
  spineTiltRad: number;
  spineScale: number;
  headYaw: number;
  headPitch: number;
  headRollRad: number;
  leftWristOffsetX: number;
  leftWristOffsetY: number;
  leftWristPos: Point2D | null;
  leftShoulderLift: number;
  leftWristWaveRad: number;
  leftPose?: HandPoseClass;
  leftFingerJointAngles?: HandJointAnglesDeg;
  leftZLayer?: 'front-of-torso' | 'behind-torso';
  rightWristOffsetX: number;
  rightWristOffsetY: number;
  rightWristPos: Point2D | null;
  rightShoulderLift: number;
  rightWristWaveRad: number;
  rightPose?: HandPoseClass;
  rightFingerJointAngles?: HandJointAnglesDeg;
  rightZLayer?: 'front-of-torso' | 'behind-torso';
  browLift: number;
  bodyMotionPulse: number;
}

export interface ExternalMotionDriveFrame {
  intent?: GestureIntent;
  leftWrist?: Point2D;
  rightWrist?: Point2D;
  leftElbow?: Point2D;
  rightElbow?: Point2D;
  leftPose?: HandPoseClass;
  rightPose?: HandPoseClass;
  leftFingerCurls?: Partial<FingerCurls>;
  rightFingerCurls?: Partial<FingerCurls>;
  leftHandInFront?: boolean;
  rightHandInFront?: boolean;
  headTiltRad?: number;
  spineLeanX?: number;
  spineLeanY?: number;
  spineTiltDeg?: number;
}

export interface GesturePoseState {
  intent: GestureIntent;
  label: string;
  leanX: number;           // px horizontal sway/lean
  leanY: number;           // px vertical nod/posture drop
  tiltRad: number;         // radians head/body tilt
  poseScale: number;       // 1.0 = neutral, >1.0 = lean in
  leftShoulderLift: number;  // px upward lift (>0 = up)
  rightShoulderLift: number; // px upward lift (>0 = up)
  leftArmAngle: number;    // radians rotation around left shoulder (+ = raise outward/up)
  rightArmAngle: number;   // radians rotation around right shoulder (- = raise outward/up)
  handWavePhase: number;   // oscillating wrist/forearm wave radians
  browLift: number;        // -0.3..1.0 subtle brow/eye expression
  leftWristDelta?: Point2D;  // normalized 0..1000 delta for 2-bone IK target
  rightWristDelta?: Point2D; // normalized 0..1000 delta for 2-bone IK target
  leftHandPose?: HandPoseClass;
  rightHandPose?: HandPoseClass;
  leftFingerCurls?: FingerCurls;
  rightFingerCurls?: FingerCurls;
  leftHandInFront?: boolean;
  rightHandInFront?: boolean;
  countDigit?: number; // 1..3 for enumeration finger counting
}

export interface HeartbeatState {
  bpm: number;
  phase01: number;     // 0..1 within current cardiac cycle (integrated)
  lub: number;         // 0..1 S1 primary pulse
  dub: number;         // 0..1 S2 secondary pulse
  pulse: number;       // 0..1 visual single-peak envelope (fast rise, slow fall)
  breathPhase: number; // -1..1 respiratory wave
  // Breath/heartbeat plan outputs (optional for legacy producers).
  breathLevel?: number;   // 0 exhaled .. ~1 inhaled
  breathRate?: number;    // breaths per minute target
  inhaling?: boolean;
  deepBreath?: boolean;
  shoulderLevel?: number; // breath level delayed ~100 ms
  headLevel?: number;     // breath level delayed further
  hrSmooth?: number;      // smoothed heart rate (bpm)
  chestDispPx?: number;   // chest displacement px at 720 canvas (rest <= 0.5)
  neckPulse?: number;     // 0..1 weak neck-side pulse
  flush?: number;         // 0..1 slight facial flush
}

export type BodyMotionMode = 'tentacles' | 'sway' | 'bounce';

export interface BodyMotionConfig {
  enabled: boolean;
  mode: BodyMotionMode;
  intensity: number; // 0.4..1.6
}

export interface SavedPortrait {
  id: string;
  name: string;
  imageDataUrl: string;
  thumbnailDataUrl?: string;
  analysis: FaceAnalysisResult;
  updatedAt: number;
}

export type AvatarVfxMode =
  | 'none'
  | 'auto-emotion'
  | 'hearts'
  | 'anger-vein'
  | 'teardrops'
  | 'sweatdrop'
  | 'shock-bolts'
  | 'blush-glow'
  | 'thought-bulb'
  | 'stars-aura'
  | 'fire'
  | 'rolling-eyes'
  | 'laser-eyes'
  | 'sparkles'
  | 'sleepy-zzz';

export type BackdropMode =
  | 'ambient-blur'
  | 'stage-gradient'
  | 'none'
  | 'transparent'
  | 'solid-dark';
