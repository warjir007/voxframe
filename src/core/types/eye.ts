// Foundation scalars (Point2D, subject/mouth/voice) plus eye/brow/glasses config types — split from core/types.ts by domain.

export type SubjectType = 'human' | 'animal' | 'stylized';

export type MouthStyle =
  | 'lips'
  | 'cat'
  | 'muzzle'
  | 'bunny'
  | 'beak'
  | 'anime'
  | 'chibi'
  | 'cartoon';

export type VoiceOption = 'Kore' | 'Puck' | 'Charon' | 'Fenrir' | 'Zephyr';

export interface Point2D {
  x: number; // Normalized 0..1000 (supports sub-pixel decimal values)
  y: number; // Normalized 0..1000 (supports sub-pixel decimal values)
}

export interface AnchorObservation {
  x: number;
  y: number;
  confidence: number; // 0..1
  visible: boolean;
  source: 'detected' | 'refined' | 'predicted' | 'geometric-fallback';
}

export interface LandmarkTrackingReport {
  overallConfidence: number; // 0..1
  mouthCornerErrorPxEst: number;
  pupilErrorPxEst: number;
  occlusions: {
    mouthOccluded: boolean;
    teethVisible: boolean;
    tongueVisible: boolean;
    blinkOrSquint: boolean;
    bangsOccluded: boolean;
    glassesDetected: boolean;
  };
  anchors: Record<string, AnchorObservation>;
}

export type EyeMaskPreset =
  | 'circle'
  | 'almond'
  | 'cat'
  | 'droopy'
  | 'anime'
  | 'narrow'
  | 'custom';

export interface EyeMaskShape {
  widthScale: number;   // 0.55..1.25 horizontal aperture width relative to orbit radius r
  heightScale: number;  // 0.18..1.15 vertical aperture height relative to orbit radius r
  upperArch: number;    // -0.25..1.0 upper lid curvature fullness
  upperPeakX: number;   // -0.45..0.45 horizontal apex shift (+ toward outer corner)
  lowerArch: number;    // -0.25..1.0 lower lid curvature fullness
  lowerPeakX: number;   // -0.45..0.45 horizontal trough shift (+ toward outer corner)
  tiltDeg: number;      // -35..35 corner axis tilt in degrees (+ outer lift)
  innerLift: number;    // -0.45..0.45 inner corner vertical offset (+ up)
  outerLift: number;    // -0.45..0.45 outer corner vertical offset (+ up)
  feather: number;      // 0..1 natural mask edge feathering softness
}

export type PupilSymmetryMode = 'parallel' | 'mirror';

export type EyelashStyle = 'natural' | 'wispy' | 'anime' | 'dramatic' | 'lower-accent';

export interface EyelashConfig {
  enabled: boolean;        // false by default (optional feature; true draws customizable eyelashes)
  style: EyelashStyle;     // lash silhouette preset style
  length: number;          // 0.25..2.20 upper lash length multiplier
  density: number;         // 4..28 number of lash strands / clusters
  thickness: number;       // 0.40..2.20 lash stroke & root thickness
  curl: number;            // -0.40..1.20 upward sweep curl curvature
  outerFlare: number;      // 0..1.0 cat-eye outer wing elongation
  lowerLashes: boolean;    // whether to draw lower eyelid lashes
  lowerLength: number;     // 0.20..1.50 lower lash length multiplier
  color: string;           // hex lash color, e.g. '#181016'
  opacity: number;         // 0.20..1.00 lash opacity
}

export type EyebrowStylePreset =
  | 'original'
  | 'natural'
  | 'arched'
  | 'straight'
  | 'thick'
  | 'slanted'
  | 'worried'
  | 'thin';

export type EyebrowRenderMode = 'warp' | 'blend' | 'draw';

export interface EyebrowConfig {
  style: EyebrowStylePreset;      // Preset silhouette ('original' = source portrait warp)
  overlayMode: EyebrowRenderMode; // 'warp' | 'blend' | 'draw'
  thickness: number;              // 0.40..2.20 brow silhouette thickness multiplier
  archHeight: number;             // -0.60..1.00 baseline arch curvature
  tailSlope: number;              // -0.80..0.80 outer tail angle (- droopy, + sharp lifted)
  innerTilt: number;              // -0.60..0.60 inner corner tilt (- sad oblique up, + fierce stern down)
  lengthScale: number;            // 0.70..1.35 horizontal brow length multiplier
  verticalOffset: number;         // -0.50..0.50 resting vertical offset
  deformationSensitivity: number; // 0.20..2.50 deformation response sensitivity multiplier
  closureCoupling: number;        // 0.00..2.00 eyelid-closure/blink follow-down linkage strength
  speechProsodyMotion?: boolean;  // Optional: frontalis/corrugator dynamic muscle motion coupled to live speech prosody & syllables (default false)
  subBrowMuscleDeform?: boolean;  // Optional: deform supraorbital muscle/skin between brow & upper eyelid during brow-lid linkage (default false)
  foreheadWrinkles?: boolean;     // Optional: render dynamic emotion-driven forehead & glabella wrinkles/creases (default false)
  foreheadWrinkleIntensity?: number; // 0.20..2.00 forehead & glabella wrinkle visibility multiplier (default 1.0)
  glabellaTightness?: number;     // 0.00..2.00 procerus & corrugator nasal-root skin tightening and micro-creases when furrowed/angry (default 1.0)
  periocularTension?: number;     // 0.00..2.00 orbicularis oculi lateral compression, lower-lid pretarsal cushion & orbital hood linkage (default 1.0)
  color: string;                  // hex color for blend/draw modes
  opacity: number;                // 0.15..1.00 brow overlay opacity
}

export interface EyePerspectiveOcclusion {
  enabled: boolean;          // true when active (e.g. for 3/4 view or side-profile eye occlusion)
  side?: 'inner' | 'outer';  // 'inner' = nasal side (nose bridge, 95% of 3/4 views); 'outer' = lateral silhouette
  inset: number;             // 0.0..0.85 horizontal occlusion depth ratio (0 = at corner, 0.4 = 40% across eye toward pupil)
  angleDeg: number;          // -45..45 degrees slant of the nose bridge line
  curvature: number;         // -0.5..0.5 curvature bow of the nasal contour
}

export interface EyeCustomConfig {
  eyelidClosure: number;    // 0..1 initial resting eyelid closure (0%..100%)
  maxEyelidClosure: number; // 0..1 maximum eyelid closure during blinks/squints (0%..100%)
  pupilOffsetX: number;     // -1..1 initial pupil/iris X offset (+ viewer right)
  pupilOffsetY: number;     // -1..1 initial pupil/iris Y offset (+ up)
  maskPreset: EyeMaskPreset;
  mask: EyeMaskShape;
  perspectiveOcclusion?: EyePerspectiveOcclusion; // 3/4 view / side profile perspective eye occlusion mask
  lashConfig?: EyelashConfig; // Optional eyelash customization
  eyeStyle?: 'standard' | 'anime' | 'chibi' | 'cartoon'; // Animation character eye rendering style
  eyelidColor?: string;   // 'auto' (default, clean harmonized skin) or '#rrggbb' custom eyelid color
  eyelidShadow?: number;  // 0.0..1.5 upper-lid crease shadow intensity multiplier (default 1.0)
  irisColor?: string;     // 'auto' (default, sampled from portrait) or '#rrggbb' custom iris tint
  scleraColor?: string;   // 'auto' (default, natural shaded white) or '#rrggbb' custom eyeball sclera base color
  scleraUniform?: boolean; // When true, fills the entire open eye aperture outside the eyeball with the uniform sclera color
  eyeRenderMode?: 'overlay' | 'native-lid'; // 'overlay' replaces eyeball; 'native-lid' preserves portrait eye & animates blink via visible+hidden lid anchors
}

export type EyeMotionPresetId =
  | 'natural'
  | 'lively'
  | 'calm'
  | 'focused'
  | 'shy'
  | 'minimal';

export interface EyeMotionConfig {
  enabled: boolean;               // Master toggle for autonomous vivid gaze & eyeball dynamics (default true)
  preset: EyeMotionPresetId;      // Active motion preset profile
  saccadeIntensity: number;       // 0.0..2.2 Ballistic saccade & fixation jump amplitude (default 1.0)
  saccadeFrequency: number;       // 0.25..2.5 Exploratory saccade cadence / glance rate (default 1.0)
  saccadeSpeed: number;           // 0.4..2.0 Ballistic saccade snap crispness vs gentle glide (default 1.0)
  gazeWanderRange: number;        // 0.0..2.0 Horizontal/vertical exploratory glance span during pauses/idle (default 1.0)
  eyeContactLock: number;         // 0.0..1.5 Conversational viewer eye-contact lock during speech & emphasis (default 1.0)
  vorStabilization: number;       // 0.0..1.5 Vestibulo-ocular reflex counter-stabilization during head turns (default 1.0)
  eyelidGazeFollow: number;       // 0.0..1.5 Vertical eyelid follow coupling when looking up/down (default 1.0)
  pupilReactivity: number;        // 0.0..2.0 Sympathetic pupil arousal dilation & hippus oscillation (default 1.0)
  catchlightLiveliness: number;   // 0.0..2.0 Corneal catchlight sparkle, shimmer & tear glisten vitality (default 1.0)
  blinkRate: number;              // 0.2..2.5 Spontaneous & gaze-shift/phrase-end reflex blink frequency (default 1.0)
}

export type GlassesFrameShapePreset =
  | 'round'
  | 'oval'
  | 'rectangular'
  | 'square'
  | 'cat-eye'
  | 'half-rim';

export interface GlassesLensFrame {
  cx: number;           // 0..1000 normalized lens center X
  cy: number;           // 0..1000 normalized lens center Y
  rx: number;           // 15..220 normalized half-width (in 0..1000 space)
  ry: number;           // 12..180 normalized half-height (in 0..1000 space)
  cornerRadius: number; // 0..1 (0 = sharp box, 0.35 = rectangular/wayfarer, 1.0 = round/oval)
  tiltDeg: number;      // -25..25 degrees frame tilt
}

export interface GlassesFrameConfig {
  enabled: boolean;               // When true, anchored glasses rim/bridge/temples are excluded from brow & eye deformation
  preset: GlassesFrameShapePreset;
  rimThickness: number;           // 4..44 (in 0..1000 space) width of frame rim band to protect
  bridgeWidth: number;            // 0..28 (in 0..1000 space) nose bridge bar thickness (0 = disabled)
  bridgeYOffset: number;          // -0.8..0.8 vertical offset relative to lens ry (- = upper rim bridge)
  templeLength: number;           // 0..80 (in 0..1000 space) outer temple hinge/arm stub length
  halfRimTopOnly?: boolean;       // True for browline / half-rim frames (protects upper rim + bridge + temples)
  preserveOverlay?: boolean;      // Default true: composites unwarped original glasses frame cleanly on top after brow/eye passes
  paintedMaskDataUrl?: string;    // Custom hand-painted protection mask PNG/WebP data URL in 1000x1000 coordinate space
  paintedMaskEnabled?: boolean;   // Whether the hand-painted protection mask exclusion is enabled (defaults to true)
  left: GlassesLensFrame;
  right: GlassesLensFrame;
}
