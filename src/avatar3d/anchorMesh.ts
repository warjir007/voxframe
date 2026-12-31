// The anchor editor's head mesh as a real Three.js object: same vertices, rings, relief,
// hair-volume / depth offsets, jaw recession, pivot and yaw/pitch/roll matrix as
// headFaceMesh3D. Geometry is normalised to the head crop, so the panel's scale applies.
// Not reproduced: the editor's secondary hair-spring lag.
import * as THREE from 'three';
import { buildHeadMeshGeometry, fillRotMat3 } from '../player/lib/renderer/headFaceMesh3D';

const VERT = `
attribute float aEdgeAlpha;
attribute float aOuterMix;
uniform vec3 uPivot;
uniform mat3 uRot;
uniform vec4 uCrop;
uniform vec4 uJaw;
uniform float uJawOpen, uRelief, uVol, uDepthScale, uSize;
uniform sampler2D uHairField, uDepth;
varying vec2 vUv;
varying float vEdge, vOuter, vShade;
void main() {
  vec2 uv0 = clamp(position.xy / uSize, 0.0, 1.0);
  float vol = texture2D(uHairField, uv0).a * smoothstep(0.18, 0.90, aOuterMix) * uVol;
  vol += (texture2D(uDepth, uv0).r - 0.52) * uDepthScale * smoothstep(0.12, 0.92, aOuterMix);
  vec3 p = vec3(position.xy, position.z * uRelief + vol);
  float jawH = max(1.0, uJaw.z - uJaw.y);
  float band = smoothstep(uJaw.y, uJaw.y + jawH * 0.35, position.y)
    * (1.0 - smoothstep(uJaw.z, uJaw.z + jawH * 0.45, position.y));
  float side = 1.0 - smoothstep(uJaw.w, uJaw.w * 2.2, abs(position.x - uJaw.x));
  p.z -= uJawOpen * jawH * 0.22 * band * side * (1.0 - smoothstep(0.0, 0.55, aOuterMix));
  vec3 r = uRot * (p - uPivot);
  vec3 w = uPivot + r;
  vec3 local = vec3((w.x - uCrop.x) / uCrop.z, -(w.y - uCrop.y) / uCrop.w, (w.z - uPivot.z) / uCrop.z);
  vUv = uv0;
  vEdge = aEdgeAlpha;
  vOuter = aOuterMix;
  vShade = clamp(1.0 + min(0.0, r.z / (uCrop.z * 0.6)) * 0.065, 0.86, 1.0);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(local, 1.0);
}`;

const FRAG = `
uniform sampler2D uFace, uMask;
varying vec2 vUv;
varying float vEdge, vOuter, vShade;
void main() {
  vec4 col = texture2D(uFace, vUv);
  float mask = smoothstep(0.10, 0.74, texture2D(uMask, vUv).a);
  float alpha = col.a * mix(1.0, mask, vOuter) * vEdge;
  if (alpha < 0.02) discard;
  gl_FragColor = vec4(col.rgb * vShade, alpha);
}`;

export interface AnchorMeshFrame {
  geometry: Parameters<typeof buildHeadMeshGeometry>;
  geometryKey: object;
  maskCanvas: HTMLCanvasElement;
  hairField: HTMLCanvasElement | null;
  depth: HTMLCanvasElement | null;
  depthStrength: number;
  crop: { x: number; y: number; w: number; h: number };
  relief: number;
  jawOpen: number;
  pose: { yaw: number; pitch: number; roll: number };
}

const data = (canvas: HTMLCanvasElement | null, fallback: number) => {
  const t: THREE.Texture = canvas
    ? new THREE.CanvasTexture(canvas)
    : new THREE.DataTexture(new Uint8Array([fallback, fallback, fallback, 0]), 1, 1);
  t.flipY = false;
  t.generateMipmaps = false;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
};

export function createAnchorMesh(liveFace: HTMLCanvasElement) {
  const face = data(liveFace, 0);
  const rot = new Float32Array(9);
  const uniforms = {
    uFace: { value: face }, uMask: { value: data(null, 0) },
    uHairField: { value: data(null, 0) }, uDepth: { value: data(null, 133) },
    uPivot: { value: new THREE.Vector3() }, uRot: { value: new THREE.Matrix3() },
    uCrop: { value: new THREE.Vector4(0, 0, 1, 1) }, uJaw: { value: new THREE.Vector4() },
    uJawOpen: { value: 0 }, uRelief: { value: 1 }, uVol: { value: 0 },
    uDepthScale: { value: 0 }, uSize: { value: liveFace.width },
  };
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.ShaderMaterial({
    uniforms, vertexShader: VERT, fragmentShader: FRAG, transparent: true, toneMapped: false,
  }));
  mesh.frustumCulled = false;
  mesh.renderOrder = 10;
  let key: object | null = null;

  return {
    mesh,
    update(f: AnchorMeshFrame, faceDirty = true) {
      const [meshData, sphere, , width, height] = f.geometry;
      if (key !== f.geometryKey) {
        key = f.geometryKey;
        const built = buildHeadMeshGeometry(...f.geometry);
        const inter = new THREE.InterleavedBuffer(new Float32Array(built.verts), 5);
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.InterleavedBufferAttribute(inter, 3, 0));
        g.setAttribute('aEdgeAlpha', new THREE.InterleavedBufferAttribute(inter, 1, 3));
        g.setAttribute('aOuterMix', new THREE.InterleavedBufferAttribute(inter, 1, 4));
        g.setIndex(new THREE.BufferAttribute(new Uint16Array(built.tris), 1));
        mesh.geometry.dispose();
        mesh.geometry = g;
        for (const [u, c, d] of [
          [uniforms.uMask, f.maskCanvas, 0], [uniforms.uHairField, f.hairField, 0], [uniforms.uDepth, f.depth, 133],
        ] as const) {
          u.value.dispose();
          u.value = data(c, d);
        }
        const v = meshData.verts, kx = width / 1000, ky = height / 1000;
        uniforms.uJaw.value.set(v[13 * 3] * kx, v[13 * 3 + 1] * ky, v[152 * 3 + 1] * ky,
          Math.abs(v[291 * 3] - v[61 * 3]) * 0.5 * kx);
        uniforms.uPivot.value.set(sphere.pivotX, sphere.pivotY, sphere.pivotZ);
        uniforms.uVol.value = sphere.rz * 0.15;
        faceDirty = true;
      }
      uniforms.uDepthScale.value = f.depth ? sphere.rz * 0.42 * f.depthStrength : 0;
      uniforms.uCrop.value.set(f.crop.x + f.crop.w / 2, f.crop.y + f.crop.h / 2, f.crop.w, f.crop.h);
      uniforms.uRelief.value = f.relief;
      uniforms.uJawOpen.value = Math.max(0, Math.min(1, f.jawOpen || 0));
      fillRotMat3(f.pose.yaw, f.pose.pitch, f.pose.roll, rot);
      uniforms.uRot.value.fromArray(rot); // column-major, as uniformMatrix3fv reads it
      if (faceDirty) face.needsUpdate = true;
    },
    dispose() {
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
      [face, uniforms.uMask.value, uniforms.uHairField.value, uniforms.uDepth.value].forEach((t) => t.dispose());
    },
  };
}
