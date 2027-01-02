// Back half of the head for the anchor mesh: a shell welded to the front silhouette
// (same px space, pivot and rotation), textured from a back-view photo.
import * as THREE from 'three';

export interface BackPhoto {
  rgba: Uint8ClampedArray;
  width: number;
  height: number;
  /** 1 = person, 0 = background. */
  fg: Uint8Array;
  box: { x0: number; x1: number; y0: number; y1: number };
}

const ANGLES = 96;
const RINGS = 16;

/** Alpha if the photo is cut out, otherwise distance from the top-corner background colour. */
export function foregroundMask(rgba: Uint8ClampedArray, w: number, h: number): Uint8Array {
  const corners = [0, w - 1, w * 4, w * 5 - 1].map((i) => i * 4);
  const cutOut = corners.some((i) => rgba[i + 3] < 128);
  const bg = [0, 1, 2].map((c) => corners.reduce((s, i) => s + rgba[i + c], 0) / corners.length);
  const out = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const p = i * 4;
    out[i] = (cutOut ? rgba[p + 3] > 128
      : Math.hypot(rgba[p] - bg[0], rgba[p + 1] - bg[1], rgba[p + 2] - bg[2]) > 30) ? 1 : 0;
  }
  return out;
}

/** Head bounds: from the crown down to the neck's narrowest row (or 1.3 widths if hidden). */
export function findHeadBox(fg: Uint8Array, w: number, h: number): BackPhoto['box'] | null {
  const rows: [number, number][] = [];
  let top = -1, max = 0, neck = -1, min = Infinity;
  for (let y = 0; y < h; y++) {
    let a = -1, b = -1;
    for (let x = 0; x < w; x++) if (fg[y * w + x]) { if (a < 0) a = x; b = x; }
    rows.push([a, b]);
    const width = a < 0 ? 0 : b - a + 1;
    if (top < 0) { if (width > w * 0.03) top = y; else continue; }
    if (neck < 0) {
      max = Math.max(max, width);
      if (width < max * 0.85 && y - top > max * 0.6) { neck = y; min = width; }
    } else if (width < min) { min = width; neck = y; }
    else if (width > min * 1.15) break;
  }
  if (top < 0) return null;
  const y1 = Math.min(h - 1, neck >= 0 && neck - top < max * 1.7 ? neck : Math.round(top + max * 1.3));
  let x0 = w, x1 = 0;
  // Width comes from the skull rows only, so shoulders never widen the head.
  for (let y = top; y <= Math.min(y1, top + Math.round(max)); y++) {
    const [a, b] = rows[y];
    if (a >= 0) { x0 = Math.min(x0, a); x1 = Math.max(x1, b); }
  }
  return { x0, x1, y0: top, y1 };
}

export async function loadBackPhoto(file: File): Promise<BackPhoto> {
  const bitmap = await createImageBitmap(file);
  const s = Math.min(1, 1024 / Math.max(bitmap.width, bitmap.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bitmap.width * s);
  c.height = Math.round(bitmap.height * s);
  const x = c.getContext('2d', { willReadFrequently: true })!;
  x.drawImage(bitmap, 0, 0, c.width, c.height);
  bitmap.close();
  const rgba = x.getImageData(0, 0, c.width, c.height).data;
  const fg = foregroundMask(rgba, c.width, c.height);
  const box = findHeadBox(fg, c.width, c.height);
  if (!box || box.x1 - box.x0 < 32) throw new Error('No head found: use a plain background.');
  return { rgba, width: c.width, height: c.height, fg, box };
}

/** Distance from (cx, cy) to the silhouette edge in each direction. */
export function silhouette(
  inside: (x: number, y: number) => boolean, cx: number, cy: number, reach: number,
): number[] {
  return Array.from({ length: ANGLES }, (_, i) => {
    const t = (i / ANGLES) * Math.PI * 2, dx = Math.cos(t), dy = Math.sin(t);
    let r = reach;
    while (r > 2 && !inside(cx + dx * r, cy + dy * r)) r -= 2;
    return r;
  });
}

export interface ShellInput {
  front: Float32Array; // [x, y, z, edgeAlpha, outerMix] per vertex, canvas px
  mask: HTMLCanvasElement;
  face: HTMLCanvasElement;
  cx: number; cy: number; rx: number; ry: number; rz: number;
  relief: number;
}

export function buildBackShell(input: ShellInput, photo: BackPhoto) {
  const { front, cx, cy, rz, relief } = input;
  const size = input.mask.width;
  const read = (canvas: HTMLCanvasElement) => {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const x = c.getContext('2d', { willReadFrequently: true })!;
    x.drawImage(canvas, 0, 0, size, size);
    return x.getImageData(0, 0, size, size).data;
  };
  const mask = read(input.mask), face = read(input.face);
  const at = (x: number, y: number) =>
    (Math.max(0, Math.min(size - 1, Math.round(y))) * size + Math.max(0, Math.min(size - 1, Math.round(x)))) * 4;
  const rim = silhouette((x, y) => mask[at(x, y) + 3] > 128, cx, cy, Math.max(input.rx, input.ry) * 1.7);

  const { box, fg, width: W, height: H } = photo;
  const bx = (box.x0 + box.x1) / 2, by = (box.y0 + box.y1) / 2;
  const back = silhouette(
    (x, y) => y >= box.y0 && y <= box.y1 && x >= 0 && x < W && fg[Math.round(y) * W + Math.round(x)] === 1,
    bx, by, Math.hypot(box.x1 - box.x0, box.y1 - box.y0) / 2,
  );

  // Seam depth follows the front mesh's outer ring (outerMix = 1), its real edge,
  // interpolated by angle and lightly smoothed.
  const ring: [number, number][] = [];
  for (let v = 0; v < front.length; v += 5) {
    if (front[v + 4] > 0.99) ring.push([Math.atan2(front[v + 1] - cy, front[v] - cx), front[v + 2] * relief]);
  }
  ring.sort((a, b) => a[0] - b[0]);
  const ringZ = (t: number) => {
    if (!ring.length) return 0;
    const angle = t > Math.PI ? t - Math.PI * 2 : t;
    let n = ring.findIndex((p) => p[0] >= angle);
    if (n < 0) n = 0;
    const a = ring[(n + ring.length - 1) % ring.length], b = ring[n];
    const turn = Math.PI * 2;
    const span = (b[0] - a[0] + turn) % turn;
    return span ? a[1] + (b[1] - a[1]) * (((angle - a[0] + turn) % turn) / span) : b[1];
  };
  const raw = rim.map((_, i) => ringZ((i / ANGLES) * Math.PI * 2));
  const rimZ = raw.map((_, i) => {
    let sum = 0;
    for (let d = -3; d <= 3; d++) sum += raw[(i + d + ANGLES) % ANGLES];
    return sum / 7 - rz * 0.02;
  });
  const deepest = Math.min(...rimZ) - rz * 0.85;

  const pos: number[] = [], uvBack: number[] = [], uvFront: number[] = [], blend: number[] = [], index: number[] = [];
  const rimBack = [0, 0, 0], rimFront = [0, 0, 0];
  for (let k = 0; k <= RINGS; k++) {
    const phi = (k / RINGS) * Math.PI / 2, rho = Math.cos(phi), s = Math.sin(phi);
    for (let i = 0; i <= ANGLES; i++) {
      const a = i % ANGLES, t = (a / ANGLES) * Math.PI * 2, dx = Math.cos(t), dy = Math.sin(t);
      pos.push(cx + dx * rim[a] * rho, cy + dy * rim[a] * rho, rimZ[a] * (1 - s) + deepest * s);
      // Seen from behind, left and right swap.
      const mirrored = (ANGLES + ANGLES / 2 - a) % ANGLES;
      const r = back[mirrored] * rho * 0.96;
      const px = bx - dx * r, py = by + dy * r;
      uvBack.push(px / W, py / H);
      // Walk inward on the front texture as the shell recedes: one fixed pixel would smear.
      const inset = 0.93 - (k / RINGS) * 0.5;
      const fx = cx + dx * rim[a] * inset, fy = cy + dy * rim[a] * inset;
      uvFront.push(fx / size, fy / size);
      blend.push(1 - THREE.MathUtils.smoothstep(k / RINGS, 0, 0.22));
      if (k === 0) {
        const p = (Math.max(0, Math.min(H - 1, Math.round(py))) * W + Math.max(0, Math.min(W - 1, Math.round(px)))) * 4;
        for (let c = 0; c < 3; c++) { rimBack[c] += photo.rgba[p + c]; rimFront[c] += face[at(fx, fy) + c]; }
      }
    }
  }
  for (let k = 0; k < RINGS; k++) {
    for (let i = 0; i < ANGLES; i++) {
      const a = k * (ANGLES + 1) + i, b = a + ANGLES + 1;
      index.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('aUvBack', new THREE.Float32BufferAttribute(uvBack, 2));
  geometry.setAttribute('aUvFront', new THREE.Float32BufferAttribute(uvFront, 2));
  geometry.setAttribute('aBlend', new THREE.Float32BufferAttribute(blend, 1));
  geometry.setIndex(index);
  // Match exposure and white balance of the two photos along the seam.
  const gain = new THREE.Vector3().fromArray(
    [0, 1, 2].map((c) => THREE.MathUtils.clamp(rimFront[c] / Math.max(1, rimBack[c]), 0.75, 1.33)),
  );
  return { geometry, gain };
}

const VERT = `
attribute vec2 aUvBack, aUvFront;
attribute float aBlend;
uniform vec3 uPivot;
uniform mat3 uRot;
uniform vec4 uCrop;
varying vec2 vBack, vFront;
varying float vBlend;
void main() {
  vec3 w = uPivot + uRot * (position - uPivot);
  vec3 local = vec3((w.x - uCrop.x) / uCrop.z, -(w.y - uCrop.y) / uCrop.w, (w.z - uPivot.z) / uCrop.z);
  vBack = aUvBack;
  vFront = aUvFront;
  vBlend = aBlend;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(local, 1.0);
}`;

const FRAG = `
uniform sampler2D uBack, uFace;
uniform vec3 uGain;
varying vec2 vBack, vFront;
varying float vBlend;
void main() {
  vec3 rgb = mix(texture2D(uBack, vBack).rgb * uGain, texture2D(uFace, vFront).rgb, vBlend);
  gl_FragColor = vec4(rgb, 1.0);
}`;

/** `shared` are the front mesh's pose uniforms, so both halves turn as one head. */
export function createBackMesh(shared: Record<'uPivot' | 'uRot' | 'uCrop' | 'uFace', THREE.IUniform>) {
  const uniforms = { ...shared, uBack: { value: null as THREE.Texture | null }, uGain: { value: new THREE.Vector3(1, 1, 1) } };
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.ShaderMaterial({
    uniforms, vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide, toneMapped: false,
  }));
  mesh.frustumCulled = false;
  mesh.visible = false;
  return {
    mesh,
    set(input: ShellInput | null, photo: BackPhoto | null) {
      mesh.visible = Boolean(input && photo);
      if (!input || !photo) return;
      const { geometry, gain } = buildBackShell(input, photo);
      mesh.geometry.dispose();
      mesh.geometry = geometry;
      uniforms.uGain.value.copy(gain);
      uniforms.uBack.value?.dispose();
      const t = new THREE.DataTexture(new Uint8Array(photo.rgba), photo.width, photo.height);
      t.minFilter = t.magFilter = THREE.LinearFilter;
      t.needsUpdate = true;
      uniforms.uBack.value = t;
    },
    dispose() {
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
      uniforms.uBack.value?.dispose();
    },
  };
}
