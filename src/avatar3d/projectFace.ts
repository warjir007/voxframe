import * as THREE from 'three';

type V3 = [number, number, number];

/**
 * Rasterise the fitted face mesh, seen from the front, into a lookup table:
 * (model x, y) -> (portrait u, v, feather alpha).
 */
export function rasterizeWarp(
  xy: ArrayLike<number>, uv: ArrayLike<number>, alpha: ArrayLike<number>,
  index: ArrayLike<number>, size: number,
): Float32Array {
  const out = new Float32Array(size * size * 4);
  for (let t = 0; t < index.length; t += 3) {
    const [a, b, c] = [index[t], index[t + 1], index[t + 2]];
    const ax = xy[a * 2] * size, ay = xy[a * 2 + 1] * size;
    const bx = xy[b * 2] * size, by = xy[b * 2 + 1] * size;
    const cx = xy[c * 2] * size, cy = xy[c * 2 + 1] * size;
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (Math.abs(area) < 1e-8) continue;
    for (let y = Math.max(0, Math.floor(Math.min(ay, by, cy))); y <= Math.min(size - 1, Math.ceil(Math.max(ay, by, cy))); y++) {
      for (let x = Math.max(0, Math.floor(Math.min(ax, bx, cx))); x <= Math.min(size - 1, Math.ceil(Math.max(ax, bx, cx))); x++) {
        const px = x + 0.5, py = y + 0.5;
        const wa = ((bx - px) * (cy - py) - (by - py) * (cx - px)) / area;
        const wb = ((cx - px) * (ay - py) - (cy - py) * (ax - px)) / area;
        const wc = 1 - wa - wb;
        if (wa < -1e-4 || wb < -1e-4 || wc < -1e-4) continue;
        const o = (y * size + x) * 4;
        out[o] = wa * uv[a * 2] + wb * uv[b * 2] + wc * uv[c * 2];
        out[o + 1] = wa * uv[a * 2 + 1] + wb * uv[b * 2 + 1] + wc * uv[c * 2 + 1];
        out[o + 2] = wa * alpha[a] + wb * alpha[b] + wc * alpha[c];
        out[o + 3] = 1;
      }
    }
  }
  return out;
}

/** Average linear-space colour a material shows at one UV. */
function albedoAt(material: THREE.Material, u: number, v: number): THREE.Color | null {
  const m = material as THREE.MeshStandardMaterial;
  if (!m.color) return null;
  const color = m.color.clone();
  const image = m.map?.image as (CanvasImageSource & { width: number; height: number }) | undefined;
  if (!image) return color;
  const c = document.createElement('canvas');
  c.width = c.height = 1;
  const x = c.getContext('2d', { willReadFrequently: true })!;
  const wrap = (n: number) => n - Math.floor(n);
  x.drawImage(image, Math.min(image.width - 8, wrap(u) * image.width),
    Math.min(image.height - 8, wrap(m.map!.flipY ? 1 - v : v) * image.height), 8, 8, 0, 0, 1, 1);
  const d = x.getImageData(0, 0, 1, 1).data;
  return color.multiply(new THREE.Color().setRGB(d[0] / 255, d[1] / 255, d[2] / 255, THREE.SRGBColorSpace));
}

export interface ProjectedFace {
  /** Recolour the model's skin and hair from the portrait. */
  setColors: (portrait: CanvasRenderingContext2D, hairHex: string) => void;
}

/**
 * Paint the live portrait into the model's own head materials, so it follows the
 * model's geometry and receives the model's lighting. Call in the rest pose.
 * Returns null when the model has no usable head surface.
 */
export function projectFace(
  root: THREE.Object3D, head: THREE.Object3D | null, box: THREE.Box3,
  face: THREE.Mesh, portrait: THREE.Texture,
): ProjectedFace | null {
  const g = face.geometry;
  const pos = g.attributes.position;
  const bounds = new THREE.Box3().setFromBufferAttribute(pos as THREE.BufferAttribute);
  const size = bounds.getSize(new THREE.Vector3());
  const min = bounds.min;
  const xy: number[] = [];
  for (let i = 0; i < pos.count; i++) xy.push((pos.getX(i) - min.x) / size.x, (pos.getY(i) - min.y) / size.y);
  const N = 512;
  const table = rasterizeWarp(xy, g.attributes.uv.array, g.attributes.aEdgeAlpha.array, g.index!.array, N);
  const half = new Uint16Array(table.length);
  table.forEach((n, i) => { half[i] = THREE.DataUtils.toHalfFloat(n); });
  const warp = new THREE.DataTexture(half, N, N, THREE.RGBAFormat, THREE.HalfFloatType);
  warp.magFilter = warp.minFilter = THREE.LinearFilter;
  warp.needsUpdate = true;

  const under = new Set<THREE.Object3D>();
  head?.traverse((o) => under.add(o));
  const tint = {
    uSkinFrom: { value: new THREE.Color(0, 0, 0) },
    uSkinGain: { value: new THREE.Vector3(1, 1, 1) },
    uSkinOn: { value: 0 },
    uHair: { value: new THREE.Color() },
    uHairLum: { value: 0.1 },
    uHairOn: { value: 0 },
  };
  const skinSamples: THREE.Color[] = [];
  const hairLums: number[] = [];
  let painted = 0;
  const meshes: THREE.Mesh[] = [];
  root.traverse((o) => { if ((o as THREE.Mesh).isMesh && o !== face && !o.userData.generatedHair) meshes.push(o as THREE.Mesh); });
  root.updateMatrixWorld(true);

  for (const mesh of meshes) {
    const isHair = /hair/i.test(`${mesh.name} ${([] as THREE.Material[]).concat(mesh.material).map((m) => m.name).join(' ')}`);
    const geo = mesh.geometry.clone();
    mesh.geometry = geo;
    const p = geo.attributes.position, n = geo.attributes.normal, t = geo.attributes.uv;
    const skinned = mesh as THREE.SkinnedMesh;
    const proj = new Float32Array(p.count * 3);
    const v = new THREE.Vector3(), nv = new THREE.Vector3();
    const normalMatrix = new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld);
    for (let i = 0; i < p.count; i++) {
      mesh.getVertexPosition(i, v).applyMatrix4(mesh.matrixWorld);
      let onHead = under.has(mesh) || box.containsPoint(v);
      if (skinned.isSkinnedMesh) {
        let w = 0;
        for (let k = 0; k < 4; k++) {
          if (under.has(skinned.skeleton.bones[geo.attributes.skinIndex.getComponent(i, k)])) {
            w += geo.attributes.skinWeight.getComponent(i, k);
          }
        }
        onHead = head ? w > 0.5 : onHead;
      }
      const s = (v.x - min.x) / size.x, q = (v.y - min.y) / size.y;
      const facing = n ? nv.fromBufferAttribute(n, i).applyMatrix3(normalMatrix).normalize().z : 1;
      const front = v.z > (box.min.z + box.max.z) / 2;
      const weight = !isHair && onHead && front ? THREE.MathUtils.smoothstep(facing, 0.0, 0.45) : 0;
      proj.set([s, q, weight], i * 3);
      if (weight > 0.5 && s > 0 && s < 1 && q > 0 && q < 1) painted++;
      // Cheek vertices tell us the model's own skin colour.
      if (t && weight > 0.8 && q > 0.3 && q < 0.5 && Math.abs(s - 0.5) > 0.18 && Math.abs(s - 0.5) < 0.34 && skinSamples.length < 40) {
        const c = albedoAt(([] as THREE.Material[]).concat(mesh.material)[0], t.getX(i), t.getY(i));
        if (c) skinSamples.push(c);
      }
    }
    geo.setAttribute('aProj', new THREE.BufferAttribute(proj, 3));

    const patched = ([] as THREE.Material[]).concat(mesh.material).map((original) => {
      const m = original.clone();
      if (isHair && t) {
        const c = albedoAt(m, t.getX(0), t.getY(0));
        if (c) hairLums.push(c.r * 0.21 + c.g * 0.72 + c.b * 0.07);
      }
      m.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, tint, {
          uWarp: { value: warp }, uFace: { value: portrait }, uIsHair: { value: isHair ? 1 : 0 },
        });
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nattribute vec3 aProj;\nvarying vec3 vProj;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\nvProj = aProj;');
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', `#include <common>
varying vec3 vProj;
uniform sampler2D uWarp, uFace;
uniform vec3 uSkinFrom, uSkinGain, uHair;
uniform float uSkinOn, uHairOn, uHairLum, uIsHair;`)
          .replace('#include <color_fragment>', `#include <color_fragment>
{
  vec3 base = diffuseColor.rgb;
  if (uIsHair > 0.5) {
    float lum = dot(base, vec3(0.21, 0.72, 0.07));
    base = mix(base, uHair * clamp(lum / max(uHairLum, 0.01), 0.4, 1.8), uHairOn);
  } else {
    // recolour only pixels whose hue and brightness are close to the model's skin
    float hue = distance(normalize(base + 1e-4), normalize(uSkinFrom + 1e-4));
    float bright = length(base) / max(length(uSkinFrom), 1e-4);
    float isSkin = (1.0 - smoothstep(0.08, 0.2, hue)) * smoothstep(0.35, 0.6, bright) * (1.0 - smoothstep(1.6, 2.2, bright));
    base = mix(base, base * uSkinGain, isSkin * uSkinOn);
  }
  vec4 w = texture2D(uWarp, vProj.xy);
  vec3 photo = texture2D(uFace, w.rg).rgb;
  photo = pow(photo, vec3(2.2));
  float inside = step(0.0, vProj.x) * step(vProj.x, 1.0) * step(0.0, vProj.y) * step(vProj.y, 1.0);
  float feather = smoothstep(0.0, 0.85, w.b);
  diffuseColor.rgb = mix(base, photo, clamp(feather * vProj.z * inside * step(0.5, w.a), 0.0, 1.0));
}`);
      };
      m.customProgramCacheKey = () => 'voxframe-face';
      m.addEventListener('dispose', () => warp.dispose());
      return m;
    });
    mesh.material = Array.isArray(mesh.material) ? patched : patched[0];
  }
  if (painted < 3) return null;

  const mid = (list: number[]) => list.sort((a, b) => a - b)[list.length >> 1];
  if (skinSamples.length) {
    const s = (k: 'r' | 'g' | 'b') => mid(skinSamples.map((c) => c[k]));
    tint.uSkinFrom.value.setRGB(s('r'), s('g'), s('b'));
  }
  if (hairLums.length) tint.uHairLum.value = mid(hairLums);

  return {
    setColors(ctx, hairHex) {
      // Cheek landmarks 50 and 280 of the portrait.
      const rgb: V3[] = [];
      for (const id of [50, 280]) {
        const d = ctx.getImageData(
          Math.round(g.attributes.uv.getX(id) * ctx.canvas.width) - 5,
          Math.round(g.attributes.uv.getY(id) * ctx.canvas.height) - 5, 10, 10,
        ).data;
        for (let i = 0; i < d.length; i += 4) rgb.push([d[i], d[i + 1], d[i + 2]]);
      }
      const to = new THREE.Color().setRGB(
        mid(rgb.map((c) => c[0])) / 255, mid(rgb.map((c) => c[1])) / 255, mid(rgb.map((c) => c[2])) / 255,
        THREE.SRGBColorSpace,
      );
      const from = tint.uSkinFrom.value;
      if (skinSamples.length) {
        const gain = (a: number, b: number) => THREE.MathUtils.clamp(a / Math.max(b, 0.02), 0.25, 4);
        tint.uSkinGain.value.set(gain(to.r, from.r), gain(to.g, from.g), gain(to.b, from.b));
        tint.uSkinOn.value = 1;
      }
      tint.uHair.value.set(hairHex);
      tint.uHairOn.value = 1;
    },
  };
}
