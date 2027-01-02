// Dental, tongue, mouth-expressive and viseme tuning types — split from core/types.ts by domain.
import type { AvatarExpression } from './session';

export type ToothType =
  | 'normal'
  | 'fang'
  | 'round'
  | 'flat'
  | 'snaggle'
  | 'gold'
  | 'missing';

export interface ToothSpec {
  id: string;
  enabled: boolean;
  type: ToothType;
  widthScale: number;  // 0.45..1.80 horizontal slot width multiplier
  heightScale: number; // 0.45..2.30 vertical crown length (fangs 1.4..2.2)
  offsetX: number;     // -0.45..0.45 horizontal shift in tooth-width units
  offsetY: number;     // -0.45..0.55 vertical protrusion toward bite plane (+ sticks out further)
  offsetZ?: number;    // -0.30..0.85 inward oral depth shift (+ recesses deeper into mouth cavity)
  tiltDeg: number;     // -28..28 axis tilt in degrees
  pointiness: number;  // 0..1 cusp sharpness (0 smooth, 1 razor fang)
}

export type GumStyle = 'natural' | 'plump' | 'minimal' | 'dark-anime' | 'cartoon';

export interface GumShapeConfig {
  show: boolean;              // Toggle gingiva rendering (default true)
  heightScale: number;        // 0.20..2.00 attached gingiva vertical height coverage (default 1.0)
  papillaLength: number;      // 0.00..2.00 interdental papilla triangle length (default 1.0)
  scallopDepth: number;       // 0.00..2.00 gingival margin scallop arch depth (default 1.0)
  opacity: number;            // 0.00..1.00 overall gum opacity (default 1.0)
  sheenIntensity: number;     // 0.00..2.00 wet mucosal specular highlight (default 1.0)
  rootGlow: number;           // 0.00..2.00 alveolar root eminence sculpting brightness (default 1.0)
  frenulumStrength: number;   // 0.00..2.00 midline labial frenulum ridge strength (default 1.0)
  marginShadow: number;       // 0.00..2.00 scalloped tooth-gum contact AO shadow (default 1.0)
  vestibuleShadow: number;    // 0.00..2.00 mucosal vestibule depth shadow (default 1.0)
  stippleTexture: number;     // 0.00..1.50 organic orange-peel gingival stippling micro-texture (default 0.5)
  offsetY: number;            // -0.50..0.50 gumline vertical shift (+ toward bite plane, - toward root)
}

export type OralCavityStyle = 'natural-depth' | 'anime-cel' | 'shadowed' | 'warm-glow';
export type TongueStyle =
  | 'anatomical'
  | 'anime-flat'
  | 'cute-round'
  | 'forked'
  | 'cat-rough'
  | 'pointed'
  | 'heart';

export type TongueMotionPresetId =
  | 'natural'
  | 'crisp'
  | 'gentle'
  | 'expressive'
  | 'minimal';

export interface TongueShapeConfig {
  real3d?: import('../tongue3d').Tongue3DConfig; // parametric WebGL tongue
  visible: boolean;           // Toggle tongue rendering inside oral cavity (default true)
  widthScale: number;         // 0.50..1.55 overall tongue body width multiplier (default 1.0)
  lengthScale: number;        // 0.55..1.50 tongue depth / vertical reach multiplier (default 1.0)
  tipWidthScale: number;      // 0.45..1.55 anterior tongue tip width multiplier (default 1.0)
  tipSharpness: number;       // 0.00..1.00 tip contour taper (0 = plump/broad, 1 = slender/pointed)
  forkDepth: number;          // 0.00..1.00 forked/heart cleft notch depth (0 = smooth, >0 = notched/split)
  sulcusDepth: number;        // 0.00..2.00 median dorsal sulcus crease strength (default 1.0)
  sheenIntensity: number;     // 0.00..2.00 mucosal moisture highlight strength (default 1.0)
  restHeight: number;         // -0.65..0.65 independent tongue height control inside oral cavity (default 0.0)
  motionPreset: TongueMotionPresetId; // Phoneme-coupled tongue motion preset
  liftGain: number;           // 0.00..2.00 alveolar d/t/n/l tip lift gain (default 1.0)
  curlGain: number;           // 0.00..2.00 retroflex zh/ch/sh/r/er curl gain (default 1.0)
  bladeGain: number;          // 0.00..2.00 palatal j/q/x/i/y/g/k dorsum arch gain (default 1.0)
  protrusionGain: number;     // 0.00..2.00 interdental th & custom protrusion gain (default 1.0)
  flattenInRound: number;     // 0.00..2.00 tongue flattening/retraction inside O/U vowels (default 1.0)
  motionSmoothness: number;   // 0.00..1.00 smoothing inertia for tongue transitions without delaying lips (default 0.35)
  microDrift: number;         // 0.00..2.00 subtle organic posture drift while speaking (default 1.0)
  archSlopeGain?: number;     // 0.00..2.00 jaw-coupled spatial slope arch height gain (default 1.0)
  thicknessGain?: number;     // 0.00..2.00 3D lateral/ventral thickness rim exposure gain (default 1.0)
}

export interface DentalArchCurveConfig {
  widthScale: number;    // 0.65..1.45 arch horizontal width multiplier (default 1.0)
  depthScale: number;    // 0.30..2.00 arch front-to-back curvature depth (default 1.0)
  curveSpan: number;     // 0.50..1.40 angular span multiplier around dental arch (default 1.0)
  smileCurveY: number;   // -1.50..2.00 vertical smile/Spee curve factor (default 1.0; 0=flat, <0=reverse)
  depthLift: number;     // 0.00..2.00 posterior molar vertical lift with depth (default 1.0)
  archPower: number;     // -0.60..0.80 square vs tapered V-arch shaping (default 0.0)
  offsetY: number;       // -0.80..0.80 entire row vertical shift in toothH units (default 0.0)
  pitchTilt: number;     // -1.00..1.00 occlusal plane front-to-back tilt (default 0.0)
  spacingScale: number;  // 0.55..1.35 arch-wide tooth spacing/tightness multiplier (default 1.0)
}

export interface DentalArchConfig {
  upper: ToothSpec[];
  lower: ToothSpec[];
  upperShow: boolean;
  lowerShow: boolean;
  teethOffsetZ?: number;  // -0.20..1.20 arch-wide inward depth recession (+ recesses deeper into oral cavity)
  archLinked?: boolean;   // true/undefined = upper & lower follow shared arch curve; false = independent
  upperArchCurve?: DentalArchCurveConfig; // Optional maxillary row curvature parameters
  lowerArchCurve?: DentalArchCurveConfig; // Optional mandibular row curvature parameters
  gumHueShift?: number;   // -0.25..0.25 subtle gum tint tweak
  enamelBright?: number;  // 0.65..1.25 overall enamel brightness
  toothRelief?: number;   // 0.00..1.80 per-tooth 3D thickness wall, labial convexity, & bevel relief (default 1.0)
  gumColor?: string;      // 'auto' or '#rrggbb' custom gingiva/gum color
  gumStyle?: GumStyle;    // Gingiva silhouette & shading style
  gumConfig?: GumShapeConfig; // Fine-grained anatomical gingiva parameterization
  cavityColor?: string;   // 'auto' or '#rrggbb' custom oral cavity backdrop color
  cavityStyle?: OralCavityStyle; // Oral cavity depth/cel shading style
  tongueColor?: string;   // 'auto' or '#rrggbb' custom tongue color
  tongueStyle?: TongueStyle; // Tongue silhouette & surface style
  tongueConfig?: TongueShapeConfig; // Detailed tongue size, shape, and phoneme motion rules
  oral3d?: import('../oral3d').Oral3DConfig; // parametric 3D teeth/gums/cavity, whole-mouth 3D toggle
}

export interface BigLaughConfig {
  widthBoost: number;       // 0.70..2.20 horizontal stretch boost during laugh/smile
  cornerLift: number;       // 0.00..2.50 upward corner curl & D-crescent lift
  upperTeethReveal: number; // 0.00..2.20 upper-lip retraction & upper teeth arch widening
  cheekLift: number;        // 0.00..2.20 apple-cheek lift & nasolabial smile crease intensity
  idleAmount: number;       // 0.00..1.00 resting smile/big-laugh baseline
  emotionCoupling: number;  // 0.00..1.50 joyful emotion -> smile/laugh mouth coupling
}

export interface OPuckerConfig {
  pinchStrength: number;    // 0.40..2.20 horizontal inward corner pinch (allows tight O narrowing)
  ringRoundness: number;    // 0.40..2.20 circular O-ring fullness & super-ellipse roundness
  lipProtrusion: number;    // 0.00..2.20 forward vermilion lip puff, cushion roll & highlight
  teethRecession: number;   // 0.00..1.00 natural teeth recession/darkening inside tight O-pucker
  idleAmount: number;       // 0.00..1.00 resting O-pucker pout baseline
  emotionCoupling: number;  // 0.00..1.50 surprise/shy emotion -> O-mouth coupling
  roundSensitivity?: number; // 0.00..2.50 speaking roundness (o/u) sensitivity, default 1.00
}

export interface SpeechSkinConfig {
  jawMobility?: number;
  lipElasticity?: number;
  sealPressure?: number;
  teethExposure?: number;
  tongueMobility?: number;
  cornerBias?: number;
  articulation?: number;
  enabled: boolean;          // Speech-driven lip-corner <-> cheek muscle coupling (default true)
  cornerCoupling: number;    // 0.00..2.00 extra speech corner lift/tightening linked with spread & openness
  cheekCoupling: number;     // 0.00..2.00 extra malar/nasolabial/buccal linkage while speaking
  microWrinkles: boolean;    // Opt-in dynamic perioral / nasolabial micro-creases (default false)
  wrinkleIntensity: number;  // 0.00..2.00 optional micro-crease strength
  muscleCouplingSensitivity?: number; // 0.00..2.00 cross-axis (horizontal<->vertical) muscle coupling, default 1.00 = gentle
  cornerMusclePull?: number; // 0.00..2.00 how strongly mouth corners pull side cheek muscles toward center during speech (default 1.00 = gentle realistic; 0 = keep cheeks still outside corners; 2 = legacy wide pull)
}

export interface MouthPerspectiveConfig {
  enabled: boolean;        // Opt-in off-axis / side-profile camera perspective sync (default false)
  yawDeg: number;          // -90..+90 horizontal angle (-90 = full left profile, 0 = frontal, +90 = full right profile)
  pitchDeg: number;        // -35..+35 vertical camera pitch (- = looking down, + = looking up)
  jawFollowChin: number;   // 0..1 synchronize jaw drop trajectory along mouth->chin axis
  teethTongueSync: number; // 0..1 rotate 3D dental arch and tongue midline with camera angle
  farSideDampen: number;   // 0..1 attenuate far-side cheek/lip pull to prevent background clipping
}

export type VisemeTuningId =
  | 'aa'
  | 'eh'
  | 'ee'
  | 'oh'
  | 'oo'
  | 'fv'
  | 'th'
  | 'dtnl'
  | 'zh'
  | 'lr'
  | 'bpm';

export type VisemeEdgeAnchorKey =
  | 'ml'
  | 'ulL'
  | 'ul'
  | 'ulR'
  | 'mr'
  | 'llR'
  | 'll'
  | 'llL';

export type VisemeEdgeRim = 'upper' | 'lower';

export interface VisemeEdgeAnchorOffset {
  du: number; // -0.38..0.38 normalized mouthWidth horizontal shift (+ right)
  dv: number; // -0.38..0.38 normalized mouthWidth vertical shift (- up, + down)
}

export interface VisemeExtraEdgeAnchor {
  id: string;
  rim: VisemeEdgeRim;
  t: number;  // 0.04..0.96 normalized position along mouth span (0 = ml, 1 = mr)
  du: number; // -0.38..0.38 normalized mouthWidth horizontal shift (+ right)
  dv: number; // -0.38..0.38 normalized mouthWidth vertical shift (- up, + down)
}

export interface VisemeEdgeAnchors {
  ml?: VisemeEdgeAnchorOffset;
  ulL?: VisemeEdgeAnchorOffset;
  ul?: VisemeEdgeAnchorOffset;
  ulR?: VisemeEdgeAnchorOffset;
  mr?: VisemeEdgeAnchorOffset;
  llR?: VisemeEdgeAnchorOffset;
  ll?: VisemeEdgeAnchorOffset;
  llL?: VisemeEdgeAnchorOffset;
  extraPoints?: VisemeExtraEdgeAnchor[];
}

export interface VisemeTuningEntry {
  opennessScale: number;          // 0.50..1.75 vertical jaw/lip openness multiplier (default 1.0)
  widthScale: number;             // 0.55..1.65 horizontal mouth width multiplier (default 1.0)
  roundnessOffset: number;        // -0.45..0.55 lip roundness/pucker offset (default 0.0)
  tongueLiftOffset: number;       // -0.60..0.75 tongue tip lift offset (default 0.0)
  tongueCurlOffset?: number;      // -0.60..0.75 retroflex tongue curl offset (default 0.0)
  tongueBladeOffset?: number;     // -0.60..0.75 tongue dorsum/blade arch offset (default 0.0)
  tongueProtrusionOffset?: number;// -0.50..0.85 interdental tongue protrusion offset (default 0.0)
  edgeAnchors?: VisemeEdgeAnchors; // Optional 8-point + custom extra mouth-edge contour offsets
}

export type VisemeTuningMap = Partial<Record<VisemeTuningId, VisemeTuningEntry>>;

export interface EmotionMouthShapePose {
  openness: number;     // 0..1.05
  spread: number;       // -1..1
  roundness: number;    // 0..1
  lipPress: number;     // 0..1
  labiodental: number;  // 0..1
}

export interface EmotionMouthShapeConfig {
  /** Whether this expression drives a linked mouth shape. */
  enabled: boolean;
  /** Optional preset template id (e.g. 'smile', 'pout', 'o_surprise', 'aa', 'custom'). */
  presetId?: string;
  /** Optional custom label shown in the expression panel. */
  label?: string;
  /** Target base mouth pose when this expression is active. */
  pose?: EmotionMouthShapePose;
  /** 0..1 overall blend weight scaled by emotion intensity (default 0.9). */
  strength: number;
  /** 0..1 blend retained during active live speech so lip-sync stays crisp (default 0.22). */
  speechBlend: number;
  /** Optional 8-point + custom extra lip-contour anchors sculpted on the real avatar. */
  edgeAnchors?: VisemeEdgeAnchors;
}

export type EmotionMouthShapeMap = Partial<Record<AvatarExpression, EmotionMouthShapeConfig>>;

export interface MouthExpressiveConfig {
  bigLaugh: BigLaughConfig;
  oPucker: OPuckerConfig;
  speechSkin: SpeechSkinConfig;
  visemeTuning?: VisemeTuningMap;
  emotionMouthShapes?: EmotionMouthShapeMap;
}

export interface VoiceTimbreProfile {
  preset:
    | 'original'
    | 'anime'
    | 'cartoon'
    | 'shonen'
    | 'deep'
    | 'robot'
    | 'radio'
    | 'deceptive'
    | 'custom';
  pitchSemitones: number;
  lowGainDb: number;
  midGainDb: number;
  highGainDb: number;
  robotMix: number;
}
