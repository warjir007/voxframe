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

export interface FaceLandmarks {
  leftEye: Point2D;          // Left pupil / iris center
  rightEye: Point2D;         // Right pupil / iris center
  leftEyeRadius?: number;    // Normalized eye orbit radius relative to image width (default 0.06)
  rightEyeRadius?: number;   // Normalized eye orbit radius relative to image width (default 0.06)
  leftIrisScale?: number;    // Independent iris/eyeball size multiplier (0.45..1.45, default 1.0)
  rightIrisScale?: number;   // Independent iris/eyeball size multiplier (0.45..1.45, default 1.0)
  leftEyeConfig?: EyeCustomConfig;  // Independent left eye closure, mask shape, and initial pupil position
  rightEyeConfig?: EyeCustomConfig; // Independent right eye closure, mask shape, and initial pupil position
  syncBothEyes?: boolean;           // Default true: keep both eyes' styles, colors, masks, lashes, and iris synchronized
  eyeMotionConfig?: EyeMotionConfig; // Parametric eyeball, saccade, VOR, eyelid-follow & catchlight dynamics
  eyebrowConfig?: EyebrowConfig;    // Custom eyebrow shape/style, deformation sensitivity & eyelid-closure linkage
  glassesConfig?: GlassesFrameConfig; // Anchored glasses frame rim/bridge to freeze & ignore during brow/eye warp
  leftEyeInner?: Point2D;    // Left medial canthus
  leftEyeOuter?: Point2D;    // Left lateral canthus
  leftEyeTop?: Point2D;      // Left upper eyelid peak
  leftEyeBottom?: Point2D;   // Left lower eyelid trough
  leftUpperLidQ1?: Point2D;  // Left upper eyelid medial quarter
  leftUpperLidQ2?: Point2D;  // Left upper eyelid lateral quarter
  leftLowerLidQ1?: Point2D;  // Left lower eyelid medial quarter
  leftLowerLidQ2?: Point2D;  // Left lower eyelid lateral quarter
  leftUpperLidExtra?: Point2D[]; // Extra upper-eyelid contour points (fine multi-anchor mode)
  leftLowerLidExtra?: Point2D[]; // Extra lower-eyelid contour points (fine multi-anchor mode)
  leftEyeContourActive?: boolean; // True when user edits fine eyelid/aperture contour points directly
  leftHiddenLid?: Point2D;       // Hidden upper-eyelid crease/skin apex (native-lid blink source band)
  leftHiddenLidInner?: Point2D;  // Hidden upper-eyelid inner shoulder
  leftHiddenLidOuter?: Point2D;  // Hidden upper-eyelid outer shoulder
  leftHiddenLidExtra?: Point2D[]; // Extra hidden upper-eyelid anchors
  leftIrisTop?: Point2D;
  leftIrisBottom?: Point2D;
  leftIrisLeft?: Point2D;
  leftIrisRight?: Point2D;
  leftIrisContourActive?: boolean; // True when user edits 4-point iris/eyeball oval contour
  leftBrow?: Point2D;        // Primary brow arch peak
  leftBrowInner?: Point2D;
  leftBrowPeak?: Point2D;
  leftBrowTail?: Point2D;
  leftBrowExtra?: Point2D[]; // Extra eyebrow contour points (total up to 9 per brow)
  rightEyeInner?: Point2D;   // Right medial canthus
  rightEyeOuter?: Point2D;   // Right lateral canthus
  rightEyeTop?: Point2D;     // Right upper eyelid peak
  rightEyeBottom?: Point2D;  // Right lower eyelid trough
  rightUpperLidQ1?: Point2D;
  rightUpperLidQ2?: Point2D;
  rightLowerLidQ1?: Point2D;
  rightLowerLidQ2?: Point2D;
  rightUpperLidExtra?: Point2D[]; // Extra upper-eyelid contour points (fine multi-anchor mode)
  rightLowerLidExtra?: Point2D[]; // Extra lower-eyelid contour points (fine multi-anchor mode)
  rightEyeContourActive?: boolean; // True when user edits fine eyelid/aperture contour points directly
  rightHiddenLid?: Point2D;       // Hidden upper-eyelid crease/skin apex (native-lid blink source band)
  rightHiddenLidInner?: Point2D;  // Hidden upper-eyelid inner shoulder
  rightHiddenLidOuter?: Point2D;  // Hidden upper-eyelid outer shoulder
  rightHiddenLidExtra?: Point2D[]; // Extra hidden upper-eyelid anchors
  rightIrisTop?: Point2D;
  rightIrisBottom?: Point2D;
  rightIrisLeft?: Point2D;
  rightIrisRight?: Point2D;
  rightIrisContourActive?: boolean; // True when user edits 4-point iris/eyeball oval contour
  eyeIrisMaskDataUrl?: string;    // Custom hand-painted eyeball/iris mask PNG data URL in 1000x1000 coordinate space
  eyeIrisMaskEnabled?: boolean;   // Whether hand-painted eyeball/iris mask overrides analytical ellipses (defaults to true)
  rightBrow?: Point2D;       // Primary brow arch peak
  rightBrowInner?: Point2D;
  rightBrowPeak?: Point2D;
  rightBrowTail?: Point2D;
  rightBrowExtra?: Point2D[]; // Extra eyebrow contour points (total up to 9 per brow)
  mouthLeft: Point2D;        // Outer left mouth corner
  mouthRight: Point2D;       // Outer right mouth corner
  innerCornerLeft?: Point2D; // Inner wet-line left corner
  innerCornerRight?: Point2D;// Inner wet-line right corner
  upperLip: Point2D;         // Outer upper lip midpoint
  lowerLip: Point2D;         // Outer lower lip midpoint
  upperLipLeft?: Point2D;
  upperLipRight?: Point2D;
  lowerLipLeft?: Point2D;
  lowerLipRight?: Point2D;
  upperLipExtra?: Point2D[]; // Extra upper lip contour anchors (total lip anchors up to 20)
  lowerLipExtra?: Point2D[]; // Extra lower lip contour anchors (total lip anchors up to 20)
  upperInnerLip?: Point2D;   // Inner upper lip midpoint on true lip edge
  lowerInnerLip?: Point2D;   // Inner lower lip midpoint on true lip edge
  upperInnerLipExtra?: Point2D[]; // Inner upper wet-line contour anchors (MediaPipe multi-anchor, max 8)
  lowerInnerLipExtra?: Point2D[]; // Inner lower wet-line contour anchors (MediaPipe multi-anchor, max 8)
  mouthOpenCenter?: Point2D; // Stomion / oral opening center
  chinJawLeft?: Point2D;     // Left outer jawline / gonial curve anchor
  chinLeft?: Point2D;        // Left chin / mentalis curve anchor
  chinBottom: Point2D;       // Jaw-opening reference (center gnathion)
  chinRight?: Point2D;       // Right chin / mentalis curve anchor
  chinJawRight?: Point2D;    // Right outer jawline / gonial curve anchor
  hairTop?: Point2D;         // Top of head / hair crown
  hairLeft?: Point2D;        // Left hair/temple outer contour
  hairRight?: Point2D;       // Right hair/temple outer contour
  hairBangLeft?: Point2D;    // Left bangs / hairline start
  hairBangCenter?: Point2D;  // Center bangs / forehead hairline peak
  hairBangRight?: Point2D;   // Right bangs / hairline end
  hairTipLeft?: Point2D;     // Left hair tip / twin-tail / sideburn end
  hairTipRight?: Point2D;    // Right hair tip / twin-tail / sideburn end
  hairExtra?: Point2D[];     // Extra hair outer contour control points (max 8)
  hairContourActive?: boolean; // True when user edits custom hair contour
  hairSwayIntensity?: number;  // Optional hair follow-through sway during head turns (0..1.5, default 0.45)
  hairRegionMaskDataUrl?: string; // Hand-painted PNG alpha mask (0..1000 space) defining hair strands for wind flutter & hair-specific 3D processing
  hairRegionMaskEnabled?: boolean; // Toggle hand-painted hair region mask (default true when mask exists)
  hairWindConfig?: HairWindConfig; // Optional breeze/wind flutter simulation parameters
  armRegionMaskDataUrl?: string; // Hand-painted PNG alpha mask (0..1000 space) defining arm boundaries and bone rigging/silhouette
  armRegionMaskEnabled?: boolean; // Toggle hand-painted arm region mask (default true when mask exists)
  neckRegionMaskDataUrl?: string; // MediaPipe-detected PNG alpha mask (0..1000 space) defining anatomical neck silhouette for split-free 3D head turns
  neckRegionMaskEnabled?: boolean; // Toggle MediaPipe neck region mask (default true when mask exists)
  depthMapDataUrl?: string; // Cached 256x256 grayscale relative depth map from browser-side Depth Anything V2 (255=near, 0=far)
  depthMapEnabled?: boolean; // Toggle Depth Anything V2 3D parallax & neck depth guidance (default true when map exists)
  depthMapStrength?: number; // Multiplier for Depth Anything V2 volumetric relief (0..1.8, default 1.0)
  faceTop?: Point2D;           // Top of face / forehead hairline crown boundary
  faceTempleLeft?: Point2D;    // Left temple / upper zygoma outer contour
  faceTempleRight?: Point2D;   // Right temple / upper zygoma outer contour
  faceCheekLeft?: Point2D;     // Left cheek outer facial contour
  faceCheekRight?: Point2D;    // Right cheek outer facial contour
  faceExtra?: Point2D[];       // Extra face perimeter control points (max 16)
  faceContourActive?: boolean; // True when user explicitly edits face perimeter anchors
  faceFeatherScale?: number;   // Outer warp feather width multiplier (0.4..2.2, default 1.0)
  faceRigidMargin?: number;    // Extra outward rigid protection margin in norm 0..1000 units (0..60, default 8)
  mouthPerspective?: MouthPerspectiveConfig; // Optional off-axis/side camera perspective sync for speaking
  throat?: Point2D;            // Optional larynx / Adam's apple / upper-throat micro-motion center (0..1000)
  throatConfig?: ThroatMotionConfig; // Subtle speech-coupled throat/hyoid micro-motion parameters
  sideViews?: import('./sideViews').SideView[];
  headSphere?: HeadSphereConfig; // Optional user-fitted 3D head sphere bounds & mask anchors (0..1000)
}

export interface HeadFaceMeshData {
  /** MediaPipe's own z, kept so side-photo depth can be redone or undone. */
  baseZ?: number[];
  sideDepthKey?: string;
  /** Flat 468 * 3 coordinates [x0, y0, z0, ...] in 0..1000 space (+z protrudes toward viewer). */
  verts: number[];
  /** Optional 256x256 (or 512x512 painted) PNG alpha mask covering head + hair + ears, no collar/shoulders. */
  hairMaskDataUrl?: string;
  /** Original auto-detected MediaPipe mask preserved so users can restore after manual brush edits. */
  autoHairMaskDataUrl?: string;
  /** True when user manually brushed or erased the mask; tells renderer not to re-fill erased contour pixels. */
  manualMaskEdited?: boolean;
}

export interface HeadSphereConfig {
  enabled: boolean;
  cx: number;         // Sphere/capsule center X (0..1000)
  cy: number;         // Sphere/capsule center Y (0..1000)
  rx: number;         // Horizontal half-radius (20..500)
  ry: number;         // Vertical half-radius (20..500)
  depthScale: number; // Depth radius rz = min(rx, ry) * depthScale (0.4..1.4, default 0.86)
  pivotX?: number;    // Optional cervical neck pivot X (0..1000)
  pivotY?: number;    // Optional cervical neck pivot Y (0..1000)
  featherPx?: number; // Soft edge feather in px (0..18, default 5)
  maskMode?: 'sphere' | 'contour'; // 'sphere' covers whole sphere/capsule; 'contour' clips to face+hair polygon
  shape?: 'sphere' | 'capsule' | 'facemesh'; // 'facemesh' = real 468-pt 3D relief + hair parallax; 'capsule' = rounded cylinder; 'sphere' = ellipsoid
  capsuleStraight?: number; // Vertical straight-body fraction of capsule half-height (0..0.65, default 0.28)
  jawStrength?: number; // Chin/jaw depth relief (0..1, default 0): depth-only lower-front bulge so pitch/yaw foreshortening reads as a real mandible; rest-pose silhouette unchanged
  chinDrop?: number; // 'facemesh' only: how far the head mesh reaches below the jaw, % of ry (0..10, default 0)
  headTiltDeg?: number; // Optional rest-pose head axis tilt alignment in degrees (-35..35)
  meshDepthScale?: number; // Relief depth multiplier for 'facemesh' mode (0.3..1.8, default 1.0)
  hairSway?: number; // Spring-damped hair follow-through lag for 'facemesh' mode (0..1.5, default 0.55)
  meshData?: HeadFaceMeshData; // Saved 468-pt 3D mesh & optional hair mask for instant reload
  autoSource?: 'mediapipe' | 'contour' | 'manual'; // How the geometry was fitted
}

export interface HairWindConfig {
  enabled?: boolean;       // Enable hair wind flutter animation (default true when hair region mask exists)
  strength?: number;       // 0.0..2.0 wind displacement strength (default 0.85)
  speed?: number;          // 0.3..2.2 gust & traveling wave speed multiplier (default 1.0)
  directionDeg?: number;   // -180..180 wind blowing direction in degrees (0=right, 180=left, default 18)
  gustiness?: number;      // 0.0..1.0 organic gust variation (default 0.6)
}

export interface ThroatMotionConfig {
  enabled: boolean;       // Enable subtle larynx/throat micro-movement during speech (default true)
  intensity: number;      // 0.0..2.0 laryngeal vertical/forward displacement multiplier (default 1.0)
  radiusScale: number;    // 0.5..1.8 throat muscle deformation radius multiplier (default 1.0)
  submentalPull: number;  // 0.0..1.5 floor-of-mouth / hyoid tension coupling (default 0.85)
  pitchFollow: number;    // 0.0..1.5 voice pitch / resonance larynx lift coupling (default 1.0)
  adamsApple?: number;    // 0.0..2.5 static 3D Adam's apple / larynx protrusion multiplier (default 1.0)
  neckFrontFlatRatio?: number; // 0.0..0.80 fraction of front 3D neck cylinder flattened (default 0.33 = front 1/3)
  chinProtectMaskDataUrl?: string; // Hand-painted PNG alpha mask (0..1000 space) locking chin/submental pixels against distortion
  chinProtectMaskEnabled?: boolean; // Toggle hand-painted chin protection mask on/off (default true when mask exists)
}

export interface FaceAnalysisResult {
  detected: boolean;
  subjectType: SubjectType;
  speciesOrLabel: string;
  mouthStyle: MouthStyle;
  suggestedVoice: VoiceOption;
  confidence: number;
  landmarks: FaceLandmarks;
  trackingReport?: LandmarkTrackingReport;
}

export interface AvatarPreset {
  id: string;
  name: string;
  category: SubjectType;
  imageUrl: string;
  analysis: FaceAnalysisResult;
}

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

export interface DentalArchConfig {
  upper: ToothSpec[];
  lower: ToothSpec[];
  upperShow: boolean;
  lowerShow: boolean;
  teethOffsetZ?: number;  // -0.20..1.20 arch-wide inward depth recession (+ recesses deeper into oral cavity)
  gumHueShift?: number;   // -0.25..0.25 subtle gum tint tweak
  enamelBright?: number;  // 0.65..1.25 overall enamel brightness
  gumColor?: string;      // 'auto' or '#rrggbb' custom gingiva/gum color
  gumStyle?: GumStyle;    // Gingiva silhouette & shading style
  gumConfig?: GumShapeConfig; // Fine-grained anatomical gingiva parameterization
  cavityColor?: string;   // 'auto' or '#rrggbb' custom oral cavity backdrop color
  cavityStyle?: OralCavityStyle; // Oral cavity depth/cel shading style
  tongueColor?: string;   // 'auto' or '#rrggbb' custom tongue color
  tongueStyle?: TongueStyle; // Tongue silhouette & surface style
  tongueConfig?: TongueShapeConfig; // Detailed tongue size, shape, and phoneme motion rules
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
