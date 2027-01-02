// Face landmarks, head mesh/sphere, hair and throat types — split from core/types.ts by domain.
import type { SubjectType, MouthStyle, VoiceOption, Point2D, LandmarkTrackingReport, EyebrowConfig, EyeCustomConfig, EyeMotionConfig, GlassesFrameConfig } from './eye';
import type { MouthPerspectiveConfig } from './oral';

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
  nasolabialLeft?: Point2D[];  // Left nasolabial fold polyline anchors, nose wing -> mouth corner (5 pts, 0..1000)
  nasolabialRight?: Point2D[]; // Right nasolabial fold polyline anchors, nose wing -> mouth corner (5 pts, 0..1000)
  nasolabialConfig?: NasolabialConfig; // Speech-driven nasolabial fold depth/width/sensitivity
  nasolabialAppleLeft?: Point2D;  // Left apple-cheek (malar) anchor for cheek bulge lift (0..1000)
  nasolabialAppleRight?: Point2D; // Right apple-cheek (malar) anchor for cheek bulge lift (0..1000)
  throat?: Point2D;            // Optional larynx / Adam's apple / upper-throat micro-motion center (0..1000)
  throatConfig?: ThroatMotionConfig; // Subtle speech-coupled throat/hyoid micro-motion parameters
  sideViews?: import('../sideViews').SideView[];
  headSphere?: HeadSphereConfig; // Optional user-fitted 3D head sphere bounds & mask anchors (0..1000)
}

export interface NasolabialConfig {
  enabled: boolean;      // Drive the anchored nasolabial folds while speaking (default false)
  depth: number;         // 0..2 fold shadow depth multiplier (default 1)
  width: number;         // 0.4..2.2 fold softness/width multiplier (default 1)
  sensitivity: number;   // 0..2 speech drive sensitivity: corner/cheek/emotion (default 1)
  restDepth: number;     // 0..1 fold visibility at rest/idle (default 0.25)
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
