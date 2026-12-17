// Split from anchorStorage.ts (behaviour-preserving modularization): types responsibility.
import { Point2D } from '../../types';

export interface DecodedMaskCache {
  dataUrl: string;
  width: number;
  height: number;
  alpha: Uint8Array;
}

export interface EyeMaskBezier {
  inner: Point2D;
  outer: Point2D;
  upperPeak: Point2D;
  lowerTrough: Point2D;
  u1c1: Point2D;
  u1c2: Point2D;
  u2c1: Point2D;
  u2c2: Point2D;
  l1c1: Point2D;
  l1c2: Point2D;
  l2c1: Point2D;
  l2c2: Point2D;
  closure: number;
  hasOcclusion?: boolean;
  occSide?: 'inner' | 'outer';
  occTop: Point2D;
  occBot: Point2D;
  occCtrl: Point2D;
}

export type LipFixedIntermediateKey =
  | 'upperLipLeft'
  | 'upperLip'
  | 'upperLipRight'
  | 'lowerLipLeft'
  | 'lowerLip'
  | 'lowerLipRight';

export type LipAnchorRef =
  | { kind: 'key'; key: LipFixedIntermediateKey }
  | { kind: 'extra'; side: 'upper' | 'lower'; index: number };

export type MultiAnchorContourGroup =
  | 'lip-upper'
  | 'lip-lower'
  | 'left-eye-upper'
  | 'left-eye-lower'
  | 'left-hidden-lid'
  | 'right-eye-upper'
  | 'right-eye-lower'
  | 'right-hidden-lid'
  | 'left-brow'
  | 'right-brow'
  | 'hair'
  | 'face';
