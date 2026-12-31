// Option A: directly reuse the anchor editor's head renderer in the 3D panel.
//
// The previous "anchor-mesh" mode only borrowed the saved 468-point data and
// re-implemented the shell in Three.js (face-only patch, landmark-remapped
// geometry, ~1/3 relief, no hair/ears), so its head-turn looked nothing like
// the anchor editor. This module instead calls the exact same
// `renderHeadFaceMesh3D` the main stage / anchor editor uses — same full-head
// dome geometry (face + cranium + ears + hair), same portrait texture, same
// segmentation mask, same anatomical pivot, pose budget, hair spring and jaw
// recession — and hands the resulting alpha canvas to the panel, which shows
// it as a camera-facing head plate on the 3D body.
//
// Honest limit: this is 2.5D. From the front (the portrait's own view) it is
// pixel-consistent with the anchor editor; orbiting the camera to the side or
// back reveals a flat plate, because a frontal photo has no back-of-head
// texture. Landmark projection remains selectable for true-3D orbiting.
import type { FaceLandmarks, MouthStyle } from '../core/types';
import { DEFAULT_FACEMESH_DEPTH } from '../core/anchors/headSphere';
import type { createAnchorMesh } from './anchorMesh';
import { renderHeadFaceMesh3D } from '../player/lib/renderer/headFaceMesh3D';
import { resolveRestingHeadSphereGeometry } from '../player/lib/renderer/headPose';
import {
  getHeadLayerCache, primeHeadMaskImage,
  type HeadLayerCache, type HeadSphereGeometry,
} from '../player/lib/renderer/headSphere3D';
import { resolveMouthGeometry } from '../player/lib/renderer/mouthGeometry';
import { applyCombinedPoseBudget, computeHeadSafeLimits, softSaturateRange } from '../player/lib/renderer/headProxy';
import { getDepthMapRaster, getDepthMapStrength } from '../player/lib/renderer/depthMap';

export interface AnchorHeadPose { yaw: number; pitch: number; roll: number }

/**
 * Same pose shaping resolveHeadPose applies on the main stage (portrait-safe
 * soft limits + combined ellipsoid budget), minus its temporal smoothing —
 * the shared frame's pose is already smoothed upstream, and stepping the
 * module-global smoother twice would double-advance it.
 */
export function anchorPoseBudget(pose: AnchorHeadPose, portraitYawDeg: number): AnchorHeadPose {
  const safe = computeHeadSafeLimits(Math.abs(portraitYawDeg) >= 8 ? portraitYawDeg : 0);
  return applyCombinedPoseBudget(
    softSaturateRange(pose.yaw, safe.yawMin, safe.yawMax),
    softSaturateRange(pose.pitch, safe.pitchMin, safe.pitchMax),
    softSaturateRange(pose.roll, safe.rollMin, safe.rollMax),
  );
}

export interface HeadCropRect { x: number; y: number; w: number; h: number }

/** Head plate crop: sphere envelope plus headroom for the turned silhouette. */
export function headCropRect(sphere: Pick<HeadSphereGeometry, 'cx' | 'cy' | 'rx' | 'ry'>, size: number): HeadCropRect {
  const padX = sphere.rx * 1.22;
  const padTop = sphere.ry * 1.18;
  const padBottom = sphere.ry * 1.3; // chin drop / jaw recession room
  const x = Math.max(0, sphere.cx - padX);
  const y = Math.max(0, sphere.cy - padTop);
  return {
    x,
    y,
    w: Math.min(size, sphere.cx + padX) - x,
    h: Math.min(size, sphere.cy + padBottom) - y,
  };
}

export interface AnchorHeadFrame {
  /** Rest-pose portrait buffer (mask/layer-cache source), size×size. */
  source: HTMLCanvasElement;
  /** Live neutral-space face texture (blink/mouth/expression already drawn). */
  liveFace: HTMLCanvasElement;
  landmarks: FaceLandmarks;
  mouthStyle: MouthStyle;
  pose: AnchorHeadPose;
  jawOpen: number;
  timeSec: number;
}

export class AnchorHeadRenderer {
  readonly canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private size: number;
  private cacheKey = '';
  private sphere: HeadSphereGeometry | null = null;
  private layerCache: HeadLayerCache | null = null;
  private portraitYawDeg = 0;
  crop: HeadCropRect = { x: 0, y: 0, w: 1, h: 1 };
  /** Sphere radii in portrait px, for sizing the plate against the model head. */
  sphereRx = 1;
  sphereRy = 1;
  sphereCx = 0;
  sphereCy = 0;

  constructor(size: number) {
    this.size = size;
    this.canvas = document.createElement('canvas');
    this.canvas.width = size;
    this.canvas.height = size;
    this.ctx = this.canvas.getContext('2d')!;
  }

  private ensureGeometry(frame: AnchorHeadFrame): boolean {
    const hs = frame.landmarks.headSphere;
    if (!hs?.meshData) return false;
    const key = `${frame.source.width}x${frame.source.height}`;
    const maskUrl = hs.meshData.hairMaskDataUrl ?? '';
    if (maskUrl && maskUrl !== this.segMaskUrl) {
      this.segMaskUrl = maskUrl;
      this.segMaskLoaded = false;
      primeHeadMaskImage(maskUrl, frame.source);
      const img = new Image();
      img.onload = () => {
        this.segMaskLoaded = true;
        // Let headSphere3D's own onload mark its cache dirty first, then refresh.
        if (typeof requestAnimationFrame === 'function') {
          requestAnimationFrame(() => { this.cachedLandmarks = null; });
        } else {
          this.cachedLandmarks = null;
        }
      };
      img.src = maskUrl;
      if (img.complete && img.naturalWidth > 0) this.segMaskLoaded = true;
    }
    if (this.sphere && this.layerCache && this.cacheKey === key
      && this.cachedLandmarks === frame.landmarks && this.cachedSource === frame.source
      && this.lastMaskVersion === this.layerCache.maskVersion) {
      return true;
    }
    const { cg, chin, le, re, mouthCenterX, throat } = resolveMouthGeometry({
      width: this.size,
      landmarks: frame.landmarks,
      mouthStyle: frame.mouthStyle,
      perspEnabled: false,
      perspFarDampen: 0,
      perspJawFollow: 0,
      perspPitchDeg: 0,
      perspYawDeg: 0,
      size: this.size,
    });
    const geo = resolveRestingHeadSphereGeometry({
      width: this.size,
      height: this.size,
      landmarks: frame.landmarks,
      bodyRig: null,
      cg,
      chin,
      le,
      mouthCenterX,
      perspEnabled: false,
      perspYawDeg: 0,
      re,
      throat,
    });
    const srcCtx = frame.source.getContext('2d', { willReadFrequently: true });
    if (!srcCtx) return false;
    const pixels = srcCtx.getImageData(0, 0, this.size, this.size).data;
    this.layerCache = getHeadLayerCache(
      frame.source, pixels, this.size, this.size, frame.landmarks,
      geo.sphere, chin.y, geo.faceHHead,
      geo.facePolyXY, geo.facePolyCount, geo.faceContourActiveFlag, geo.faceRigidMarginPx,
      geo.hairPolyXY, geo.hairPolyCount, geo.hairContourActiveFlag,
    );
    this.sphere = geo.sphere;
    this.portraitYawDeg = cg.autoEstYawDeg;
    this.crop = headCropRect(geo.sphere, this.size);
    this.buildUnderlay(frame);
    // Long hair falls below the sphere envelope: widen the crop to the
    // actual head-mask / underlay bounds so hair tips are not cut.
    const mCtx = (this.underlay ?? this.layerCache.maskCanvas)
      .getContext('2d', { willReadFrequently: true });
    if (mCtx) {
      const md = mCtx.getImageData(0, 0, this.size, this.size).data;
      let minX = this.size, minY = this.size, maxX = 0, maxY = 0;
      for (let y = 0; y < this.size; y += 2) {
        for (let x = 0; x < this.size; x += 2) {
          if (md[(y * this.size + x) * 4 + 3] > 24) {
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          }
        }
      }
      if (maxX > minX && maxY > minY) {
        const pad = 14;
        const x0 = Math.max(0, Math.min(this.crop.x, minX - pad));
        const y0 = Math.max(0, Math.min(this.crop.y, minY - pad));
        const x1 = Math.min(this.size, Math.max(this.crop.x + this.crop.w, maxX + pad));
        const y1 = Math.min(this.size, Math.max(this.crop.y + this.crop.h, maxY + pad));
        this.crop = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
      }
    }
    this.sphereRx = geo.sphere.rx;
    this.sphereRy = geo.sphere.ry;
    this.sphereCx = geo.sphere.cx;
    this.sphereCy = geo.sphere.cy;
    this.lastMaskVersion = this.layerCache.maskVersion;
    this.cacheKey = key;
    this.cachedLandmarks = frame.landmarks;
    this.cachedSource = frame.source;
    return true;
  }

  private cachedLandmarks: FaceLandmarks | null = null;
  private cachedSource: HTMLCanvasElement | null = null;
  private segMaskUrl = '';
  private segMaskLoaded = false;
  private lastMaskVersion = -1;
  // Static photo-hair underlay below the jaw: the anchor mesh dome ends at
  // the chin and the anchor editor's base portrait shows shoulder-length
  // hair underneath; the plate needs that layer or long hair is cut off.
  private underlay: HTMLCanvasElement | null = null;
  private underlayUrl = '';
  private underlayImg: HTMLImageElement | null = null;

  private buildUnderlay(frame: AnchorHeadFrame): void {
    const url = frame.landmarks.headSphere?.meshData?.hairMaskDataUrl ?? '';
    if (!url || !this.sphere) { this.underlay = null; return; }
    if (url !== this.underlayUrl) {
      this.underlayUrl = url;
      this.underlay = null;
      const img = new Image();
      img.onload = () => { this.underlayImg = img; this.cachedLandmarks = null; };
      img.src = url;
      this.underlayImg = img.complete && img.naturalWidth ? img : null;
    }
    const img = this.underlayImg;
    if (!img || this.underlay) return;
    const c = document.createElement('canvas');
    c.width = c.height = this.size;
    const g = c.getContext('2d', { willReadFrequently: true })!;
    g.drawImage(frame.source, 0, 0, this.size, this.size);
    g.globalCompositeOperation = 'destination-in';
    g.drawImage(img, 0, 0, this.size, this.size);
    // Fade in below the jaw only, so the turning mesh never ghosts against
    // a static copy of the head above the chin.
    const y0 = this.sphere.pivotY;
    const y1 = this.sphere.pivotY + this.sphere.ry * 0.45;
    const grad = g.createLinearGradient(0, y0, 0, y1);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(1, 'rgba(0,0,0,1)');
    g.fillStyle = grad;
    g.fillRect(0, 0, this.size, this.size);
    this.underlay = c;
  }

  /** Drive the 3D mesh with exactly what `render` would hand the editor renderer. */
  updateMesh(mesh: ReturnType<typeof createAnchorMesh>, frame: AnchorHeadFrame, faceDirty = true): boolean {
    const hs = frame.landmarks.headSphere;
    if (!hs?.meshData || !this.ensureGeometry(frame) || !this.sphere || !this.layerCache) return false;
    const depth = getDepthMapRaster(frame.landmarks);
    mesh.update({
      geometry: [hs.meshData, this.sphere, hs, this.size, this.size, false],
      geometryKey: this.layerCache,
      maskCanvas: this.layerCache.maskCanvas,
      maskVersion: this.layerCache.maskVersion,
      hairField: this.layerCache.hairFieldCanvas,
      hairFieldVersion: this.layerCache.hairFieldVersion,
      depth: depth?.canvas ?? null,
      depthVersion: depth?.version ?? 0,
      depthStrength: depth ? getDepthMapStrength(frame.landmarks) : 0,
      crop: this.crop,
      relief: Math.max(0.3, Math.min(1.8, hs.meshDepthScale ?? DEFAULT_FACEMESH_DEPTH)),
      sideViews: frame.landmarks.sideViews,
      jawOpen: frame.jawOpen,
      pose: anchorPoseBudget(frame.pose, this.portraitYawDeg),
    }, faceDirty);
    return true;
  }

  /** Static photo hair below the jaw (null until loaded). */
  get hairUnderlay() { return this.underlay; }

  /** Render one frame; returns false when no anchor mesh is saved. */
  render(frame: AnchorHeadFrame): boolean {
    const hs = frame.landmarks.headSphere;
    if (!hs?.meshData || !this.ensureGeometry(frame) || !this.sphere || !this.layerCache) {
      return false;
    }
    const pose = anchorPoseBudget(frame.pose, this.portraitYawDeg);
    const depthMap = getDepthMapRaster(frame.landmarks);
    this.ctx.clearRect(0, 0, this.size, this.size);
    if (this.underlay) this.ctx.drawImage(this.underlay, 0, 0);
    renderHeadFaceMesh3D({
      outCtx: this.ctx,
      headCanvas: frame.liveFace,
      maskTexCanvas: this.layerCache.maskCanvas,
      maskVersion: this.layerCache.maskVersion,
      hairFieldCanvas: this.layerCache.hairFieldCanvas,
      hairFieldVersion: this.layerCache.hairFieldVersion,
      depthMapCanvas: depthMap?.canvas ?? null,
      depthMapVersion: depthMap?.version ?? 0,
      depthMapStrength: depthMap ? getDepthMapStrength(frame.landmarks) : 0,
      width: this.size,
      height: this.size,
      sphere: this.sphere,
      headSphere: hs,
      meshData: hs.meshData,
      jawOpen: frame.jawOpen,
      yaw: pose.yaw,
      pitch: pose.pitch,
      roll: pose.roll,
      timeSec: frame.timeSec,
      isMiniature: false,
      effScale: 1,
      showWireframe: false,
      neck: null,
    });
    return true;
  }
}
