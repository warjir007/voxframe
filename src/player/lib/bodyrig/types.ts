// Split from bodyRigEngine.ts (behaviour-preserving modularization): types responsibility.
import { BodyRigBindingMode, FingerCurls, HandJointAnglesDeg, HandKeypoints21, HandPoseClass, Point2D } from '../../../core/types';

/** 2D affine matrix [a, b, c, d, tx, ty]: x' = a*x + c*y + tx, y' = b*x + d*y + ty */
export type Mat2D = [number, number, number, number, number, number];

export interface SolvedArmPose {
  shoulder: Point2D;
  elbow: Point2D;
  wrist: Point2D;
  palmCenter: Point2D;
  upperRotRad: number;
  forearmRotRad: number;
  wristRotRad: number;
  poseClass: HandPoseClass;
  fingerCurls: FingerCurls;
  fingerJointAngles: HandJointAnglesDeg;
  handKeypoints: HandKeypoints21;
  zLayer: 'front-of-torso' | 'behind-torso';
  displacementMag: number;
}

export interface ArmMeshGrid {
  cols: number;
  rows: number;
  roiX: number;
  roiY: number;
  roiW: number;
  roiH: number;
  vertexCount: number;
  uvs: Float32Array;                 // [u0, v0, u1, v1, ...] source coords inside armCutoutCanvas
  restCoords: Float32Array;          // [gx0, gy0, gx1, gy1, ...] canvas pixel coords
  weights: Float32Array;             // [wTorso, wUpper, wForearm, wHand] per vertex
  armpitFollowWeights: Float32Array; // Localized smooth armpit crease follow weights per vertex
  indices: Uint16Array;              // [i0, i1, i2, ...]
  activeTriangles: number[];         // Triangle indices to render (alpha > 5)
  /** 1 for fully opaque interior triangles (safe to expand 0.9px to hide AA seams), 0 for feathered boundary triangles. */
  triExpand?: Uint8Array;
  deformedCoords: Float32Array;      // Reusable deformed coordinates buffer [x0', y0', ...]
  rigV2?: boolean;
  limits?: { shoulder: [number, number]; elbow: [number, number]; wrist: [number, number] };
}

export interface FingerStripMesh {
  fingerIndex: 0 | 1 | 2 | 3 | 4; // 0=thumb, 1=index, 2=middle, 3=ring, 4=pinky
  isThumb: boolean;
  cols: number;
  rows: number;
  vertexCount: number;
  restCoords: Float32Array;     // [x0, y0, ...] in canvas px
  uvs: Float32Array;            // [u0, v0, ...] local coords inside fingerCutoutCanvas
  boneIndices: Uint8Array;      // 3 bone indices per vertex [b0, b1, b2] in {0=Wrist, 1=MCP, 2=PIP, 3=DIP}
  boneWeights: Float32Array;    // 3 weights per vertex [w0, w1, w2], sum = 1.0
  indices: Uint16Array;
  activeTriangles: number[];
  deformedCoords: Float32Array; // Pre-allocated output buffer [x0', y0', ...]
  fingerCutoutCanvas: HTMLCanvasElement;
  cutoutOriginX: number;
  cutoutOriginY: number;
}

export interface HandSubMesh {
  thumbSideSign: 1 | -1;
  restJointsPx: Array<{ x: number; y: number }>; // 21 keypoints in canvas px
  fingerStrips: FingerStripMesh[];
}

export interface ArmLbsSegmentCache {
  handedness: 'left' | 'right';
  roiX: number;
  roiY: number;
  roiW: number;
  roiH: number;
  shoulderPx: { x: number; y: number };
  elbowPx: { x: number; y: number };
  wristPx: { x: number; y: number };
  palmPx: { x: number; y: number };
  upperArmRadiusPx: number;
  handClipRadiusPx?: number;
  outwardDirX: number;
  bgPatchCanvas: HTMLCanvasElement;
  bgEraseCanvas?: HTMLCanvasElement;
  armCutoutCanvas: HTMLCanvasElement;
  /** Rigid palm + arm cutout with protruding finger blades faded out so bent fingers never leave static ghosts */
  armPalmCutoutCanvas?: HTMLCanvasElement;
  /** Independent high-density 5-finger sub-mesh with palm-root overlap & 3-weight vertex skinning */
  handSubMesh?: HandSubMesh;
  /** Optional visualization overlay (Blue=Protect, Yellow=Feather, Green=ArmMask) shown only when Bones overlay is active */
  debugMaskCanvas?: HTMLCanvasElement;
  torsoPolyPx?: Array<{ x: number; y: number }>;
  armpitPx?: { x: number; y: number };
  upperArmEdgePx?: { x: number; y: number };
  /** Per-pixel skinning weights inside cutout: 0 = torso, 1 = upperArm, 2 = forearm, 3 = hand */
  wUpper: Float32Array;
  wForearm: Float32Array;
  wHand: Float32Array;
  alphaMask: Uint8ClampedArray;
  meshGrid?: ArmMeshGrid;
  restHandKeypointsPx?: Array<{ x: number; y: number }>;
  /** Layered rigid prototype layers (bindingMode='layered-rigid'). */
  layered?: {
    upper: HTMLCanvasElement;
    fore: HTMLCanvasElement;
    hand: HTMLCanvasElement;
    joints: { s: { x: number; y: number }; e: { x: number; y: number }; w: { x: number; y: number } };
    limits: { shoulder: [number, number]; elbow: [number, number]; wrist: [number, number] };
    capRadii: { s: number; e: number; w: number };
    /** v2 forearm-only: fore/hand/strip rotate about elbow, upper static. */
    v2?: {
      fore: HTMLCanvasElement; hand: HTMLCanvasElement; strip: HTMLCanvasElement;
      elbow: { x: number; y: number }; safeRange: [number, number]; softStrip: boolean;
    };
  };
}

export interface BodySegRigCache {
  size: number;
  bindingMode: BodyRigBindingMode;
  torsoHeadMaskCanvas: HTMLCanvasElement;
  leftArm?: ArmLbsSegmentCache;
  rightArm?: ArmLbsSegmentCache;
}
