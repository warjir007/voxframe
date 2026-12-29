import * as THREE from 'three';
import { FACE_MESH_OVAL_LOOP, FACE_MESH_TRIANGLES } from '../player/lib/renderer/faceMeshTopology';

export interface FaceFit { scale: number; x: number; y: number; z: number; relief: number }
export const DEFAULT_FIT: FaceFit = { scale: 1, x: 0, y: 0, z: 0, relief: 0.35 };

export function findBone(root: THREE.Object3D, re: RegExp): THREE.Object3D | null {
  let hit: THREE.Object3D | null = null;
  root.traverse((o) => { if (!hit && (o as THREE.Bone).isBone && re.test(o.name)) hit = o; });
  return hit;
}

export const findHead = (root: THREE.Object3D) =>
  findBone(root, /head(?!.*(top|end|nub))/i) ?? findBone(root, /neck/i);

/** World-space box of the vertices driven by the head bone; top slice of the model as fallback. */
export function headBox(root: THREE.Object3D, head: THREE.Object3D | null): THREE.Box3 {
  const box = new THREE.Box3();
  const v = new THREE.Vector3();
  const under = new Set<THREE.Object3D>();
  head?.traverse((o) => under.add(o));
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    const mesh = o as THREE.SkinnedMesh;
    if (!mesh.isSkinnedMesh) return;
    const { skinIndex, skinWeight, position } = mesh.geometry.attributes;
    for (let i = 0; i < position.count; i++) {
      let w = 0;
      for (let k = 0; k < 4; k++) {
        if (under.has(mesh.skeleton.bones[skinIndex.getComponent(i, k)])) w += skinWeight.getComponent(i, k);
      }
      if (w > 0.6) box.expandByPoint(mesh.getVertexPosition(i, v).applyMatrix4(mesh.matrixWorld));
    }
  });
  if (!box.isEmpty()) return box;
  const all = new THREE.Box3().setFromObject(root);
  const h = all.max.y - all.min.y;
  return new THREE.Box3(
    new THREE.Vector3(-h * 0.06, all.max.y - h * 0.13, all.min.z),
    new THREE.Vector3(h * 0.06, all.max.y, all.max.z),
  );
}

/** Ring distance from the face outline, used to feather the edge. */
function edgeRings(): number[] {
  const ring = new Array<number>(468).fill(9);
  FACE_MESH_OVAL_LOOP.forEach((i) => (ring[i] = 0));
  for (let r = 1; r <= 3; r++) {
    for (let t = 0; t < FACE_MESH_TRIANGLES.length; t += 3) {
      const tri = [FACE_MESH_TRIANGLES[t], FACE_MESH_TRIANGLES[t + 1], FACE_MESH_TRIANGLES[t + 2]];
      if (tri.some((i) => ring[i] === r - 1)) tri.forEach((i) => { if (ring[i] > r) ring[i] = r; });
    }
  }
  return ring;
}

/**
 * Build the 468-point face, shrink-wrapped onto the model's head (world space).
 * `verts` are MediaPipe coords in 0..1000 of the portrait, so they double as UVs.
 */
export function buildFace(
  verts: number[], texture: THREE.Texture, root: THREE.Object3D, box: THREE.Box3, fit: FaceFit,
): THREE.Mesh {
  const size = box.getSize(new THREE.Vector3());
  const mid = box.getCenter(new THREE.Vector3());
  const left = 234 * 3, right = 454 * 3, top = 10 * 3 + 1, chin = 152 * 3 + 1;
  const k = (size.x * 0.78 * fit.scale) / Math.abs(verts[right] - verts[left]);
  const cx = (verts[left] + verts[right]) / 2;
  const cy = (verts[top] + verts[chin]) / 2;
  const targets: THREE.Object3D[] = [];
  root.traverse((o) => { if ((o as THREE.Mesh).isMesh) targets.push(o); });
  const ray = new THREE.Raycaster();
  const back = new THREE.Vector3(0, 0, -1);
  const rings = edgeRings();
  const pos: number[] = [], uv: number[] = [], color: number[] = [];
  const eps = size.z * 0.012;
  for (let i = 0; i < 468; i++) {
    const x = mid.x + (verts[i * 3] - cx) * k + fit.x * size.x;
    const y = mid.y - size.y * 0.08 - (verts[i * 3 + 1] - cy) * k + fit.y * size.y;
    ray.set(new THREE.Vector3(x, y, box.max.z + size.z), back);
    const hit = ray.intersectObjects(targets, false)[0];
    // Rays that miss, or pass through to the back of the head, fall back to the box front.
    const surface = hit && hit.point.z > mid.z ? hit.point.z : mid.z + size.z * 0.3;
    const inner = Math.min(1, rings[i] / 3);
    const relief = Math.max(0, verts[i * 3 + 2]) * k * fit.relief * inner;
    pos.push(x, y, surface + eps + relief + fit.z * size.z);
    uv.push(verts[i * 3] / 1000, 1 - verts[i * 3 + 1] / 1000);
    color.push(1, 1, 1, [0, 0.45, 0.85, 1][Math.min(3, rings[i])]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(color, 4));
  g.setIndex(Array.from(FACE_MESH_TRIANGLES));
  const face = new THREE.Mesh(g, new THREE.MeshBasicMaterial({
    map: texture, vertexColors: true, transparent: true, side: THREE.DoubleSide, toneMapped: false,
  }));
  face.renderOrder = 2;
  return face;
}
