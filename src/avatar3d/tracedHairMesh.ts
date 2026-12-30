import * as THREE from 'three';
import type { LandmarkFit, TargetSurface } from './landmarkFit';

/**
 * Volumetric 3D hair shell built directly from a user-traced silhouette mask
 * painted over the original portrait image.
 *
 * Uses the exact same `LandmarkFit` and `TargetSurface` as the face projection
 * so bangs, temples, side-locks, and hair tips align 1:1 with the 3D face with
 * zero distortion and zero impact on lip-sync performance.
 */

export interface TracedHairOptions {
  /** Volumetric thickness multiplier (0.4..1.8). */
  thickness?: number;
  /** Slight front/back Z shift relative to head depth (-0.08..0.08). */
  offsetZ?: number;
  /** Generate a rounded back-of-head volume so orbiting 180° looks complete. */
  wrapBack?: boolean;
  /** Base colour for the inferred back/side hair shell (hex). */
  color?: string;
  /** Portrait image canvas used to texture the front face of the traced hair. */
  portraitCanvas?: HTMLCanvasElement | null;
  /** Grid resolution for the traced contour mesh (default 84). */
  gridSize?: number;
}

export interface HairHeightField {
  size: number;
  /** Binary/alpha coverage (0..1) per grid cell, row-major (row 0 = top of portrait). */
  alpha: Float32Array;
  /** Smoothly tapered 0..1 dome height derived from distance to the traced outline. */
  height: Float32Array;
  /** Bounding box of active pixels in normalised grid coords (0..1). */
  bounds: { x0: number; y0: number; x1: number; y1: number };
  /** True when enough painted pixels exist to form a 3D mesh. */
  hasHair: boolean;
}

/**
 * Compute a smooth dome height field (0 at outline, 1 deep inside) from a painted
 * alpha mask (0..255). Pure JS so it can be unit-tested without WebGL.
 */
export function computeHairHeightField(
  maskAlpha: ArrayLike<number>,
  maskW: number,
  maskH: number,
  gridSize = 84,
): HairHeightField {
  const n = gridSize;
  const alpha = new Float32Array(n * n);
  let minX = n, minY = n, maxX = -1, maxY = -1;
  let active = 0;

  // Box-downsample mask onto working grid for clean anti-aliased silhouettes.
  const sx = maskW / n;
  const sy = maskH / n;
  for (let y = 0; y < n; y++) {
    const my0 = Math.floor(y * sy);
    const my1 = Math.min(maskH, Math.max(my0 + 1, Math.ceil((y + 1) * sy)));
    for (let x = 0; x < n; x++) {
      const mx0 = Math.floor(x * sx);
      const mx1 = Math.min(maskW, Math.max(mx0 + 1, Math.ceil((x + 1) * sx)));
      let sum = 0, cnt = 0;
      for (let my = my0; my < my1; my++) {
        const row = my * maskW;
        for (let mx = mx0; mx < mx1; mx++) {
          sum += maskAlpha[row + mx] ?? 0;
          cnt++;
        }
      }
      const a = cnt > 0 ? sum / (cnt * 255) : 0;
      alpha[y * n + x] = a;
      if (a > 0.18) {
        active++;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (active < 10 || maxX <= minX || maxY <= minY) {
    return {
      size: n,
      alpha,
      height: new Float32Array(n * n),
      bounds: { x0: 0, y0: 0, x1: 0, y1: 0 },
      hasHair: false,
    };
  }

  // Two-pass Chamfer distance transform from outside pixels (gives smooth rounded volume).
  const INF = 1e6;
  const dist = new Float32Array(n * n);
  for (let i = 0; i < n * n; i++) dist[i] = alpha[i] > 0.2 ? INF : 0;

  const diag = 1.4142;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const i = y * n + x;
      let d = dist[i];
      if (d === 0) continue;
      if (x > 0) d = Math.min(d, dist[i - 1] + 1);
      if (y > 0) d = Math.min(d, dist[i - n] + 1);
      if (x > 0 && y > 0) d = Math.min(d, dist[i - n - 1] + diag);
      if (x < n - 1 && y > 0) d = Math.min(d, dist[i - n + 1] + diag);
      dist[i] = d;
    }
  }
  for (let y = n - 1; y >= 0; y--) {
    for (let x = n - 1; x >= 0; x--) {
      const i = y * n + x;
      let d = dist[i];
      if (d === 0) continue;
      if (x < n - 1) d = Math.min(d, dist[i + 1] + 1);
      if (y < n - 1) d = Math.min(d, dist[i + n] + 1);
      if (x < n - 1 && y < n - 1) d = Math.min(d, dist[i + n + 1] + diag);
      if (x > 0 && y < n - 1) d = Math.min(d, dist[i + n - 1] + diag);
      dist[i] = d;
    }
  }

  let maxDist = 1;
  for (let i = 0; i < n * n; i++) {
    if (dist[i] < INF && dist[i] > maxDist) maxDist = dist[i];
  }
  // Cap saturation radius so thick buns/bangs stay pillowy instead of pointy cones.
  const capDist = Math.max(3, Math.min(maxDist, n * 0.14));
  const rawH = new Float32Array(n * n);
  for (let i = 0; i < n * n; i++) {
    if (alpha[i] <= 0.08) continue;
    const t = Math.min(1, dist[i] / capDist);
    // Smooth elliptical dome profile (round cross-section at the rim, flat-smooth plateau inside).
    rawH[i] = Math.sqrt(Math.max(0, 1 - (1 - t) * (1 - t))) * Math.min(1, alpha[i] * 1.6);
  }

  // One light box-smoothing pass removes discrete grid stepping along the silhouette.
  const height = new Float32Array(n * n);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const i = y * n + x;
      if (rawH[i] <= 0.001) continue;
      let sum = 0, cnt = 0;
      for (let dy = -1; dy <= 1; dy++) {
        const yy = y + dy;
        if (yy < 0 || yy >= n) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx;
          if (xx < 0 || xx >= n) continue;
          sum += rawH[yy * n + xx];
          cnt++;
        }
      }
      height[i] = sum / cnt;
    }
  }

  return {
    size: n,
    alpha,
    height,
    bounds: { x0: minX / n, y0: minY / n, x1: (maxX + 1) / n, y1: (maxY + 1) / n },
    hasHair: true,
  };
}

/**
 * Sample a representative hair colour from the portrait inside the traced mask
 * (used for the inferred back/side hair shell so front and back match naturally).
 */
export function sampleTracedHairColor(
  portrait: HTMLCanvasElement | null | undefined,
  maskAlpha: ArrayLike<number>,
  maskW: number,
  maskH: number,
  fallback = '#2b2118',
): string {
  if (!portrait) return fallback;
  try {
    const tmp = document.createElement('canvas');
    tmp.width = 128;
    tmp.height = 128;
    const tctx = tmp.getContext('2d', { willReadFrequently: true });
    if (!tctx) return fallback;
    tctx.drawImage(portrait, 0, 0, 128, 128);
    const data = tctx.getImageData(0, 0, 128, 128).data;
    let r = 0, g = 0, b = 0, n = 0;
    for (let y = 0; y < 128; y += 2) {
      const my = Math.floor((y / 128) * maskH);
      for (let x = 0; x < 128; x += 2) {
        const mx = Math.floor((x / 128) * maskW);
        if ((maskAlpha[my * maskW + mx] ?? 0) < 160) continue;
        const i = (y * 128 + x) * 4;
        if (data[i + 3] < 200) continue;
        r += data[i];
        g += data[i + 1];
        b += data[i + 2];
        n++;
      }
    }
    if (n < 6) return fallback;
    const hex = (v: number) => Math.max(0, Math.min(255, Math.round(v / n))).toString(16).padStart(2, '0');
    return `#${hex(r)}${hex(g)}${hex(b)}`;
  } catch {
    return fallback;
  }
}

/**
 * Create a clean RGBA CanvasTexture containing the portrait photo cropped strictly
 * to the user's traced hair alpha mask (with gentle edge anti-aliasing).
 */
function createHairPhotoTexture(
  portrait: HTMLCanvasElement,
  maskAlpha: ArrayLike<number>,
  maskW: number,
  maskH: number,
): THREE.CanvasTexture {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.drawImage(portrait, 0, 0, size, size);

  const img = ctx.getImageData(0, 0, size, size);
  const px = img.data;
  const sx = maskW / size;
  const sy = maskH / size;
  for (let y = 0; y < size; y++) {
    const my = Math.min(maskH - 1, Math.floor(y * sy));
    const mRow = my * maskW;
    for (let x = 0; x < size; x++) {
      const mx = Math.min(maskW - 1, Math.floor(x * sx));
      const a = maskAlpha[mRow + mx] ?? 0;
      const o = (y * size + x) * 4;
      // Keep interior solid, soft-clip outer rim for clean anti-aliased hair edges.
      px[o + 3] = a > 180 ? 255 : a < 28 ? 0 : Math.min(255, Math.round(((a - 28) / 152) * 255));
    }
  }
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(c);
  tex.flipY = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Build the complete 3D hair group in rest-pose world coordinates aligned 1:1
 * to the 3D head and landmark-projected face.
 */
export function buildTracedHairMesh(
  maskAlpha: ArrayLike<number>,
  maskW: number,
  maskH: number,
  landmarkFit: LandmarkFit,
  target: TargetSurface,
  opts: TracedHairOptions = {},
): THREE.Group | null {
  const gridSize = opts.gridSize ?? 84;
  const field = computeHairHeightField(maskAlpha, maskW, maskH, gridSize);
  if (!field.hasHair) return null;

  const thicknessMul = opts.thickness ?? 1.0;
  const offsetZ = (opts.offsetZ ?? 0) * target.depth;
  const wrapBack = opts.wrapBack !== false;
  const n = field.size;
  const midY = (target.minY + target.maxY) * 0.5;
  const rx = Math.max(1e-4, target.width * 0.5);
  const ry = Math.max(1e-4, target.height * 0.5);
  const rz = Math.max(1e-4, target.depth * 0.5);
  const maxThick = rz * 0.30 * thicknessMul;

  const hairColorHex = opts.color ?? sampleTracedHairColor(opts.portraitCanvas, maskAlpha, maskW, maskH);

  // Smooth skull ellipsoid Z at any world (x, y) so the hair wraps cleanly over the
  // temples, crown, and jawline without floating off or colliding into the face.
  const skullFrontZ = (x: number, y: number): number => {
    const nx = (x - target.centerX) / (rx * 1.04);
    const ny = (y - midY) / (ry * 1.04);
    const r2 = nx * nx + ny * ny;
    if (r2 >= 0.98) {
      // Hair hanging outside the skull silhouette (long hair / side flares) drapes near z = centerZ.
      const fade = Math.max(0, 1 - (r2 - 0.98) * 0.8);
      return target.centerZ + rz * 0.14 * fade;
    }
    return target.centerZ + rz * Math.sqrt(Math.max(0.02, 1 - r2));
  };

  // Build front textured shell covering every active grid quad.
  const fPos: number[] = [];
  const fUv: number[] = [];
  const fIdx: number[] = [];
  const vertMap = new Int32Array(n * n).fill(-1);

  const getFrontVert = (gx: number, gy: number): number => {
    const gi = gy * n + gx;
    const existing = vertMap[gi];
    if (existing >= 0) return existing;
    const u = (gx + 0.5) / n;
    const v = (gy + 0.5) / n;
    const wp = landmarkFit.mapPoint(u * 1000, v * 1000);
    const h = field.height[gi];
    // Stand proud of the skull by a tiny cushion + smooth rounded dome thickness.
    const zBase = skullFrontZ(wp.x, wp.y);
    const z = zBase + rz * 0.032 + h * maxThick + offsetZ;
    const id = fPos.length / 3;
    fPos.push(wp.x, wp.y, z);
    fUv.push(u, v);
    vertMap[gi] = id;
    return id;
  };

  // Back shell mirrors behind the skull for complete 360° volume when orbiting.
  const bPos: number[] = [];
  const bCol: number[] = [];
  const bIdx: number[] = [];
  const bMap = new Int32Array(n * n).fill(-1);
  const baseColor = new THREE.Color(hairColorHex);
  const darkColor = baseColor.clone().multiplyScalar(0.58);

  const getBackVert = (gx: number, gy: number): number => {
    const gi = gy * n + gx;
    const existing = bMap[gi];
    if (existing >= 0) return existing;
    const u = (gx + 0.5) / n;
    const v = (gy + 0.5) / n;
    const wp = landmarkFit.mapPoint(u * 1000, v * 1000);
    const h = field.height[gi];
    const nx = (wp.x - target.centerX) / (rx * 1.04);
    const ny = (wp.y - midY) / (ry * 1.04);
    const r2 = nx * nx + ny * ny;
    const backSkull = r2 < 0.98
      ? target.centerZ - rz * 1.03 * Math.sqrt(Math.max(0.02, 1 - r2))
      : target.centerZ - rz * 0.16;
    const z = backSkull - h * maxThick * 0.9 + offsetZ;
    const id = bPos.length / 3;
    bPos.push(wp.x, wp.y, z);
    // Subtle vertical strand variation on the inferred back layer.
    const strand = 0.5 + 0.5 * Math.sin(u * 120 + Math.sin(v * 9) * 1.8);
    const shade = 0.65 + strand * 0.35 - v * 0.14;
    const c = darkColor.clone().lerp(baseColor, Math.max(0, Math.min(1, shade)));
    bCol.push(c.r, c.g, c.b);
    bMap[gi] = id;
    return id;
  };

  // Emit front & back triangles for every quad containing any painted hair.
  for (let y = 0; y < n - 1; y++) {
    for (let x = 0; x < n - 1; x++) {
      const i00 = y * n + x;
      const i10 = i00 + 1;
      const i01 = i00 + n;
      const i11 = i01 + 1;
      const maxA = Math.max(field.alpha[i00], field.alpha[i10], field.alpha[i01], field.alpha[i11]);
      if (maxA < 0.12) continue;

      const a = getFrontVert(x, y);
      const b = getFrontVert(x + 1, y);
      const c = getFrontVert(x, y + 1);
      const d = getFrontVert(x + 1, y + 1);
      fIdx.push(a, c, b, b, c, d);

      if (wrapBack) {
        const ba = getBackVert(x, y);
        const bb = getBackVert(x + 1, y);
        const bc = getBackVert(x, y + 1);
        const bd = getBackVert(x + 1, y + 1);
        // Reversed winding faces -Z.
        bIdx.push(ba, bb, bc, bb, bd, bc);
      }
    }
  }

  if (fIdx.length === 0) return null;

  const group = new THREE.Group();
  group.name = 'tracedHair';
  group.userData.generatedHair = true;

  // Front hair shell textured directly from the original photo.
  const fGeo = new THREE.BufferGeometry();
  fGeo.setAttribute('position', new THREE.Float32BufferAttribute(fPos, 3));
  fGeo.setAttribute('uv', new THREE.Float32BufferAttribute(fUv, 2));
  fGeo.setIndex(fIdx);
  fGeo.computeVertexNormals();

  const photoTex = opts.portraitCanvas
    ? createHairPhotoTexture(opts.portraitCanvas, maskAlpha, maskW, maskH)
    : null;

  const fMat = photoTex
    ? new THREE.MeshStandardMaterial({
        map: photoTex,
        transparent: true,
        alphaTest: 0.08,
        roughness: 0.72,
        metalness: 0.03,
        side: THREE.DoubleSide,
      })
    : new THREE.MeshStandardMaterial({
        color: hairColorHex,
        roughness: 0.65,
        metalness: 0.04,
        side: THREE.DoubleSide,
      });

  const frontMesh = new THREE.Mesh(fGeo, fMat);
  frontMesh.name = 'traced-hair-front';
  frontMesh.userData.generatedHair = true;
  frontMesh.renderOrder = 3;
  group.add(frontMesh);

  if (wrapBack && bIdx.length > 0) {
    // Soft dome capping the rear crown seamlessly behind the skull.
    const bGeo = new THREE.BufferGeometry();
    bGeo.setAttribute('position', new THREE.Float32BufferAttribute(bPos, 3));
    bGeo.setAttribute('color', new THREE.Float32BufferAttribute(bCol, 3));
    bGeo.setIndex(bIdx);
    bGeo.computeVertexNormals();

    const bMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.66,
      metalness: 0.04,
      side: THREE.DoubleSide,
    });
    const backMesh = new THREE.Mesh(bGeo, bMat);
    backMesh.name = 'traced-hair-back';
    backMesh.userData.generatedHair = true;
    backMesh.renderOrder = 2;
    group.add(backMesh);

    // Side-wall rim strip connecting front & back silhouettes so 90° profile views look solid.
    const rimPos: number[] = [];
    const rimCol: number[] = [];
    const rimIdx: number[] = [];
    const isIn = (gx: number, gy: number) =>
      gx >= 0 && gx < n && gy >= 0 && gy < n && field.alpha[gy * n + gx] > 0.14;
    const pushQuad = (x0: number, y0: number, x1: number, y1: number) => {
      const fi0 = vertMap[y0 * n + x0];
      const fi1 = vertMap[y1 * n + x1];
      const bi0 = bMap[y0 * n + x0];
      const bi1 = bMap[y1 * n + x1];
      if (fi0 < 0 || fi1 < 0 || bi0 < 0 || bi1 < 0) return;
      const base = rimPos.length / 3;
      rimPos.push(
        fPos[fi0 * 3], fPos[fi0 * 3 + 1], fPos[fi0 * 3 + 2],
        fPos[fi1 * 3], fPos[fi1 * 3 + 1], fPos[fi1 * 3 + 2],
        bPos[bi0 * 3], bPos[bi0 * 3 + 1], bPos[bi0 * 3 + 2],
        bPos[bi1 * 3], bPos[bi1 * 3 + 1], bPos[bi1 * 3 + 2],
      );
      for (let k = 0; k < 4; k++) rimCol.push(darkColor.r, darkColor.g, darkColor.b);
      rimIdx.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
    };
    for (let y = 0; y < n - 1; y++) {
      for (let x = 0; x < n - 1; x++) {
        if (!isIn(x, y)) continue;
        if (!isIn(x, y - 1)) pushQuad(x, y, x + 1, y);
        if (!isIn(x, y + 1)) pushQuad(x + 1, y + 1, x, y + 1);
        if (!isIn(x - 1, y)) pushQuad(x, y + 1, x, y);
        if (!isIn(x + 1, y)) pushQuad(x + 1, y, x + 1, y + 1);
      }
    }
    if (rimIdx.length > 0) {
      const rGeo = new THREE.BufferGeometry();
      rGeo.setAttribute('position', new THREE.Float32BufferAttribute(rimPos, 3));
      rGeo.setAttribute('color', new THREE.Float32BufferAttribute(rimCol, 3));
      rGeo.setIndex(rimIdx);
      rGeo.computeVertexNormals();
      const rimMesh = new THREE.Mesh(
        rGeo,
        new THREE.MeshStandardMaterial({
          vertexColors: true,
          roughness: 0.72,
          metalness: 0.02,
          side: THREE.DoubleSide,
        }),
      );
      rimMesh.name = 'traced-hair-rim';
      rimMesh.userData.generatedHair = true;
      rimMesh.renderOrder = 2;
      group.add(rimMesh);
    }

    // Subtle crown cap closing the upper scalp behind the forehead when viewed from above.
    const capGeo = new THREE.SphereGeometry(rx * 1.03, 32, 20, 0, Math.PI * 2, 0, Math.PI * 0.56);
    capGeo.scale(1, (ry / rx) * 0.98, (rz / rx) * 1.02);
    const capMat = new THREE.MeshStandardMaterial({
      color: darkColor,
      roughness: 0.74,
      metalness: 0.02,
      side: THREE.DoubleSide,
    });
    const cap = new THREE.Mesh(capGeo, capMat);
    cap.position.set(target.centerX, midY + ry * 0.06, target.centerZ - rz * 0.06 + offsetZ);
    cap.rotation.x = -0.22;
    cap.name = 'traced-hair-cap';
    cap.userData.generatedHair = true;
    cap.renderOrder = 1;
    group.add(cap);
  }

  return group;
}
