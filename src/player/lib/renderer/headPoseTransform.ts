// Pure head-pose transform maths (no DOM / no state) so the renderer and
// offline tests share one implementation.
//
// Model: the face interior (eyes/brows/mouth, drawn by the overlay stages
// through the same affine) takes the FULL translation; the head silhouette
// (ears, crown, hair edge) only takes a fraction of it. The difference is
// depth parallax: features travel across the head like on a turning sphere,
// instead of the whole head sliding as one flat sticker.

/** Interior travel is boosted a little; the silhouette moves by `silFrac` of it. */
const YAW_INTERIOR_GAIN = 1.35;
const PITCH_INTERIOR_GAIN = 1.15;
const YAW_SILHOUETTE_FRAC = 0.30;
const PITCH_SILHOUETTE_FRAC = 0.50;

export interface HeadPoseTransformInput {
  /** Soft-saturated pose (see headPose.ts). */
  yaw: number;
  pitch: number;
  roll: number;
  eyeSpan: number;
  chinSpan: number;
  size: number;
  hasProfileYaw: boolean;
  perspHeadSin: number;
  absHeadSin: number;
  absHeadCos: number;
  /**
   * Optional 3D-proxy silhouette scale for this pose. Replaces the linear
   * yaw/pitch foreshortening heuristics when provided (the ellipsoid proxy
   * includes the depth that keeps a turning head from shrinking like a card).
   */
  proxyScaleX?: number;
  proxyScaleY?: number;
}

export interface HeadPoseTransform {
  /** Face-interior translation (what the overlay affine uses). */
  headTx: number;
  headTy: number;
  headSx: number;
  headSy: number;
  headRot: number;
  /** Fraction of headTx/headTy that the head silhouette follows (0..1). */
  silFracX: number;
  silFracY: number;
}

export function computeHeadPoseTransform(i: HeadPoseTransformInput): HeadPoseTransform {
  const { yaw, pitch, roll, eyeSpan, chinSpan, size, hasProfileYaw, perspHeadSin, absHeadSin, absHeadCos } = i;
  const yawSlideScale = absHeadCos * absHeadCos;
  const headTx =
    yaw * Math.min(eyeSpan * 0.145, size * 0.028) * (0.16 + 0.84 * yawSlideScale) * YAW_INTERIOR_GAIN;
  const headTy =
    -pitch * Math.min(chinSpan * 0.185, size * 0.037) * (0.18 + 0.82 * absHeadCos) * PITCH_INTERIOR_GAIN;
  const yawForeshorten = 1 - Math.abs(yaw) * 0.028;
  const profileSx =
    1 - yaw * perspHeadSin * (0.045 + 0.075 * absHeadSin) - Math.abs(yaw) * 0.022;
  const headSx = hasProfileYaw
    ? Math.max(0.86, Math.min(1.12, profileSx * (i.proxyScaleX ?? 1)))
    : Math.max(0.94, Math.min(1.12, i.proxyScaleX ?? yawForeshorten));
  const headSy = Math.max(
    0.938,
    Math.min(1, i.proxyScaleY ?? Math.max(0.938, 1 - Math.abs(pitch) * 0.040))
  );
  const headRot = Math.max(
    -0.26,
    Math.min(
      0.26,
      roll * (0.50 + 0.44 * absHeadCos) +
        yaw * (0.026 * absHeadCos - perspHeadSin * 0.024 * absHeadSin) -
        pitch * perspHeadSin * (0.095 + 0.11 * absHeadSin)
    )
  );
  return { headTx, headTy, headSx, headSy, headRot, silFracX: YAW_SILHOUETTE_FRAC, silFracY: PITCH_SILHOUETTE_FRAC };
}
