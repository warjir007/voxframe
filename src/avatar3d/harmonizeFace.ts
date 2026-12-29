import * as THREE from 'three';

type RGB = [number, number, number];

const median = (a: number[]) => (a.length ? [...a].sort((x, y) => x - y)[a.length >> 1] : 0);

/**
 * Harmonic (seamless-clone) fill: fixed vertices keep their colour difference,
 * every other vertex relaxes to the average of its neighbours.
 */
export function solveTone(count: number, index: ArrayLike<number>, fixed: Map<number, RGB>): Float32Array {
  const adj = Array.from({ length: count }, () => new Set<number>());
  for (let i = 0; i < index.length; i += 3) {
    const t = [index[i], index[i + 1], index[i + 2]];
    t.forEach((a) => t.forEach((b) => { if (a !== b) adj[a].add(b); }));
  }
  const list = adj.map((s) => [...s]);
  const values = [...fixed.values()];
  const mean = [0, 1, 2].map((c) => median(values.map((v) => v[c])));
  const out = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) out.set(fixed.get(i) ?? mean, i * 3);
  for (let it = 0; it < 200; it++) {
    for (let i = 0; i < count; i++) {
      if (fixed.has(i) || !list[i].length) continue;
      for (let c = 0; c < 3; c++) {
        let sum = 0;
        for (const n of list[i]) sum += out[n * 3 + c];
        out[i * 3 + c] = sum / list[i].length;
      }
    }
  }
  return out;
}

/**
 * Match the pasted face to the model's *rendered* skin (material + texture + lights):
 * render once without the face, compare the pixels under its outer ring with the
 * portrait's rim colour, and spread that difference across the face.
 * Call with the camera facing the face.
 */
export function harmonizeFace(
  renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera,
  face: THREE.Mesh, portrait: CanvasRenderingContext2D, strength = 0.85,
): boolean {
  const g = face.geometry;
  const pos = g.attributes.position, uv = g.attributes.uv;
  const mix = g.attributes.aOuterMix, tone = g.attributes.aTone as THREE.BufferAttribute;
  const outer: number[] = [], oval: number[] = [];
  for (let i = 0; i < pos.count; i++) {
    if (mix.getX(i) > 0.99) outer.push(i);
    else if (mix.getX(i) > 0.05) oval.push(i);
  }

  face.visible = false;
  renderer.render(scene, camera);
  face.visible = true;
  const gl = renderer.getContext();
  const W = gl.drawingBufferWidth, H = gl.drawingBufferHeight;
  const px = new Uint8Array(4);
  const v = new THREE.Vector3();
  face.updateWorldMatrix(true, false);
  camera.updateMatrixWorld();

  const diffs = new Map<number, RGB>();
  for (const o of outer) {
    let near = oval[0], best = Infinity;
    for (const i of oval) {
      const d = (uv.getX(i) - uv.getX(o)) ** 2 + (uv.getY(i) - uv.getY(o)) ** 2;
      if (d < best) { best = d; near = i; }
    }
    v.fromBufferAttribute(pos, o).applyMatrix4(face.matrixWorld).project(camera);
    const x = Math.round((v.x * 0.5 + 0.5) * W), y = Math.round((v.y * 0.5 + 0.5) * H);
    if (x < 0 || y < 0 || x >= W || y >= H) continue;
    gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    const photo = portrait.getImageData(
      Math.round(uv.getX(near) * (portrait.canvas.width - 1)),
      Math.round(uv.getY(near) * (portrait.canvas.height - 1)), 1, 1,
    ).data;
    if (px[3] < 250 || photo[3] < 250) continue;
    diffs.set(o, [0, 1, 2].map((c) => (px[c] - photo[c]) / 255) as RGB);
  }
  if (diffs.size < 12) return false;

  // Hair, background or clothing under the rim are outliers: keep each sample near the median.
  const mid = [0, 1, 2].map((c) => median([...diffs.values()].map((d) => d[c])));
  diffs.forEach((d) => {
    for (let c = 0; c < 3; c++) {
      d[c] = THREE.MathUtils.clamp(THREE.MathUtils.clamp(d[c], mid[c] - 0.08, mid[c] + 0.08), -0.3, 0.3);
    }
  });

  const solved = solveTone(pos.count, g.index!.array, diffs);
  for (let i = 0; i < pos.count; i++) {
    const s = mix.getX(i) > 0.05 ? 1 : strength;
    tone.setXYZ(i, solved[i * 3] * s, solved[i * 3 + 1] * s, solved[i * 3 + 2] * s);
  }
  tone.needsUpdate = true;
  return true;
}
