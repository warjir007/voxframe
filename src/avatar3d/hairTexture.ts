import * as THREE from 'three';
import type { HairMaskAlpha } from './hairReconstruct';

/** Tileable strand map: grey = brightness, alpha = frayed tips. Tint with the hair colour. */
export function createStrandTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 512;
  const x = c.getContext('2d')!;
  x.fillStyle = '#999';
  x.fillRect(0, 0, 1024, 440);
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 2600; i++) {
    const sx = rnd() * 1024, end = 380 + rnd() * 132, bend = (rnd() - 0.5) * 22;
    const g = Math.round(95 + rnd() * 160);
    x.strokeStyle = `rgba(${g},${g},${g},${0.35 + rnd() * 0.6})`;
    x.lineWidth = 0.6 + rnd() * 1.8;
    for (const o of [-1024, 0, 1024]) {
      x.beginPath();
      x.moveTo(sx + o, 0);
      x.bezierCurveTo(sx + o + bend, end * 0.33, sx + o - bend, end * 0.66, sx + o + bend * 0.4, end);
      x.stroke();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

/** Cut the real hair pixels out of the portrait (mask space = portrait 0..1000). */
export function paintPhotoHair(
  target: HTMLCanvasElement, source: HTMLCanvasElement, mask: HairMaskAlpha,
  face: { cx: number; cy: number; rx: number; ry: number },
): void {
  const n = target.width;
  const m = document.createElement('canvas');
  m.width = mask.width; m.height = mask.height;
  const mx = m.getContext('2d')!;
  const data = mx.createImageData(mask.width, mask.height);
  for (let i = 0; i < mask.width * mask.height; i++) {
    const px = ((i % mask.width) + 0.5) * (1000 / mask.width);
    const py = (Math.floor(i / mask.width) + 0.5) * (1000 / mask.height);
    // A head+hair mask also covers the face: cut a soft ellipse out of it.
    const e = Math.hypot((px - face.cx) / face.rx, (py - face.cy) / face.ry);
    const keep = mask.hairOnly ? 1 : THREE.MathUtils.smoothstep(e, 0.95, 1.12);
    // Erode by two mask pixels so background around the hair never bleeds in.
    let a = mask.alpha[i];
    for (const o of [-2, 2, -2 * mask.width, 2 * mask.width]) a = Math.min(a, mask.alpha[i + o] ?? 0);
    data.data[i * 4 + 3] = a * keep;
  }
  mx.putImageData(data, 0, 0);
  const x = target.getContext('2d')!;
  x.clearRect(0, 0, n, n);
  x.drawImage(source, 0, 0, n, n);
  x.globalCompositeOperation = 'destination-in';
  x.filter = 'blur(2px)';
  x.drawImage(m, 0, 0, n, n);
  x.filter = 'none';
  x.globalCompositeOperation = 'source-over';
}

/** Least-squares line through (x, y): maps model space to portrait UV. */
export function fitLine(x: number[], y: number[]): [number, number] {
  const n = x.length;
  const mx = x.reduce((a, b) => a + b, 0) / n, my = y.reduce((a, b) => a + b, 0) / n;
  let num = 0, den = 0;
  for (let i = 0; i < n; i++) { num += (x[i] - mx) * (y[i] - my); den += (x[i] - mx) ** 2; }
  const k = den ? num / den : 0;
  return [k, my - k * mx];
}

/** Give the hair shell strands everywhere, and the photo's own hair on its front. */
export function dressHair(
  group: THREE.Group, face: THREE.Mesh, strands: THREE.Texture, photo: THREE.Texture, color: string,
): void {
  const pos = face.geometry.attributes.position, uv = face.geometry.attributes.uv;
  const xs: number[] = [], ys: number[] = [], us: number[] = [], vs: number[] = [];
  for (let i = 0; i < 468; i++) {
    xs.push(pos.getX(i)); ys.push(pos.getY(i)); us.push(uv.getX(i)); vs.push(uv.getY(i));
  }
  const [au, bu] = fitLine(xs, us), [av, bv] = fitLine(ys, vs);
  const shell = group.children[0] as THREE.Mesh;
  const g = shell.geometry;
  const p = g.attributes.position;
  const COLS = 73, rows = p.count / COLS;
  const strandUv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    strandUv.set([((i % COLS) / (COLS - 1)) * 3, 1 - Math.floor(i / COLS) / (rows - 1)], i * 2);
  }
  g.setAttribute('uv', new THREE.BufferAttribute(strandUv, 2));
  const material = new THREE.MeshStandardMaterial({
    color, map: strands, alphaTest: 0.35, alphaToCoverage: true, roughness: 0.45, metalness: 0.08, side: THREE.DoubleSide,
  });
  material.color.multiplyScalar(1.6); // the grey strand map averages about 0.35 in linear space
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      uPhoto: { value: photo }, uMap: { value: new THREE.Vector4(au, bu, av, bv) },
    });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform vec4 uMap;\nvarying vec3 vPhoto;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
vPhoto = vec3(uMap.x * position.x + uMap.y, uMap.z * position.y + uMap.w,
  smoothstep(0.15, 0.7, normalize(normal).z));`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uPhoto;\nvarying vec3 vPhoto;')
      .replace('#include <map_fragment>', `#include <map_fragment>
{
  vec4 h = texture2D(uPhoto, vPhoto.xy);
  diffuseColor.rgb = mix(diffuseColor.rgb, pow(h.rgb, vec3(2.2)), h.a * vPhoto.z);
}`);
  };
  material.customProgramCacheKey = () => 'voxframe-hair';
  (shell.material as THREE.Material).dispose();
  shell.material = material;
  shell.userData.generatedHair = true;
  // A slightly smaller opaque-ish underlayer gives depth between the frayed tips.
  const under = new THREE.Mesh(g, new THREE.MeshStandardMaterial({
    color: new THREE.Color(color).multiplyScalar(0.8), map: strands, alphaTest: 0.2,
    roughness: 0.8, side: THREE.DoubleSide,
  }));
  g.computeBoundingBox();
  const c = g.boundingBox!.getCenter(new THREE.Vector3());
  under.scale.setScalar(0.975);
  under.position.copy(c).multiplyScalar(0.025);
  under.userData.generatedHair = true;
  group.add(under);
}
