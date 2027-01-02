// The anchor editor's head mesh as a real Three.js object: same vertices, rings, relief,
// hair-volume / depth offsets, jaw recession, pivot and yaw/pitch/roll matrix as
// headFaceMesh3D. Geometry is normalised to the head crop, so the panel's scale applies.
// Not reproduced: the editor's secondary hair-spring lag.
import * as THREE from 'three';
import { createBackMesh, DEFAULT_BACK_ALIGN, type BackAlign, type BackPhoto } from './backShell';
import { fitView } from '../core/sideDepth';
import { sideColorGain } from '../player/lib/renderer/sideTextures';
import { pickSideViews, type SideView } from '../core/sideViews';
import { buildHeadMeshGeometry, fillRotMat3 } from '../player/lib/renderer/headFaceMesh3D';

/**
 * Per-vertex (u, v, weight) in one side photo, for every vertex including the ear and
 * temple rings: the same turned-head projection that was fitted on the face points.
 */
export function sideProjection(
  verts: ArrayLike<number>, stride: number, front: ArrayLike<number>,
  view: SideView, width: number, height: number,
): Float32Array {
  const count = verts.length / stride;
  const out = new Float32Array(count * 3);
  const fit = fitView(front, view);
  if (!fit) return out;
  const kx = width / 1000, ky = height / 1000;
  const cx = ((front[234 * 3] + front[454 * 3]) / 2) * kx;
  const half = (Math.abs(front[454 * 3] - front[234 * 3]) / 2) * kx;
  // sin's sign says which half turns toward the camera in this photo.
  const near = fit.sin > 0 ? -1 : 1;
  for (let i = 0; i < count; i++) {
    const x = verts[i * stride] / kx, y = verts[i * stride + 1] / ky;
    const z = verts[i * stride + 2] / ((kx + ky) / 2);
    const dx = (verts[i * stride] - cx) / half;
    const lateral = THREE.MathUtils.smoothstep(dx * near, 0.45, 0.85);
    const rim = 1 - THREE.MathUtils.smoothstep(verts[i * stride + 4], 0.45, 0.85);
    const u = (fit.s * (x * fit.cos + z * fit.sin + fit.tx)) / (view.aspect ?? 1);
    const v = fit.s * y + fit.ty;
    const inside = u > 0 && u < 1 && v > 0 && v < 1;
    out.set([u, v, inside ? lateral * rim : 0], i * 3);
  }
  return out;
}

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
attribute vec3 aSideA;
attribute vec3 aSideB;
varying vec3 vSideA, vSideB;
varying float vEdge, vOuter, vShade, vTurn;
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
  vSideA = aSideA;
  vSideB = aSideB;
  // 0 when seen head-on (front view stays pixel-identical), 1 from about 40 degrees.
  vec3 ahead = uRot * vec3(0.0, 0.0, 1.0);
  vec3 seen = normalize(normalMatrix * vec3(ahead.x, -ahead.y, ahead.z));
  vTurn = smoothstep(0.04, 0.24, 1.0 - abs(seen.z));
  vShade = clamp(1.0 + min(0.0, r.z / (uCrop.z * 0.6)) * 0.065, 0.86, 1.0);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(local, 1.0);
}`;

const FRAG = `
uniform sampler2D uFace, uMask, uSideA, uSideB;
uniform vec3 uGainA, uGainB;
uniform float uSolid;
varying vec3 vSideA, vSideB;
varying float vTurn;
varying vec2 vUv;
varying float vEdge, vOuter, vShade;
void main() {
  vec4 col = texture2D(uFace, vUv);
  float mask = smoothstep(0.10, 0.74, texture2D(uMask, vUv).a);
  float edgeAlpha = mix(mix(1.0, mask, vOuter) * vEdge, 1.0, uSolid);
  float alpha = col.a * edgeAlpha;
  if (alpha < 0.004) discard;
  vec3 rgb = col.rgb;
  vec4 sA = texture2D(uSideA, vSideA.xy);
  rgb = mix(rgb, sA.rgb * uGainA, clamp(vSideA.z * vTurn * sA.a, 0.0, 1.0));
  vec4 sB = texture2D(uSideB, vSideB.xy);
  rgb = mix(rgb, sB.rgb * uGainB, clamp(vSideB.z * vTurn * sB.a, 0.0, 1.0));
  gl_FragColor = vec4(rgb * vShade, alpha);
}`;

export interface AnchorMeshFrame {
  geometry: Parameters<typeof buildHeadMeshGeometry>;
  geometryKey: object;
  maskCanvas: HTMLCanvasElement;
  maskVersion?: number;
  hairField: HTMLCanvasElement | null;
  hairFieldVersion?: number;
  depth: HTMLCanvasElement | null;
  depthVersion?: number;
  depthStrength: number;
  crop: { x: number; y: number; w: number; h: number };
  relief: number;
  jawOpen: number;
  pose: { yaw: number; pitch: number; roll: number };
  sideViews?: SideView[];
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
    uSideA: { value: data(null, 0) }, uSideB: { value: data(null, 0) },
    uGainA: { value: new THREE.Vector3(1, 1, 1) }, uGainB: { value: new THREE.Vector3(1, 1, 1) },
    uHairField: { value: data(null, 0) }, uDepth: { value: data(null, 133) },
    uPivot: { value: new THREE.Vector3() }, uRot: { value: new THREE.Matrix3() },
    uCrop: { value: new THREE.Vector4(0, 0, 1, 1) }, uJaw: { value: new THREE.Vector4() },
    uJawOpen: { value: 0 }, uRelief: { value: 1 }, uVol: { value: 0 },
    uDepthScale: { value: 0 }, uSize: { value: liveFace.width },
    uSolid: { value: 0 },
  };
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.ShaderMaterial({
    uniforms,
    vertexShader: VERT,
    fragmentShader: FRAG,
    transparent: true,
    depthTest: true,
    // Open single-shell face/hair mesh relies on DEPTH_TEST rather than CULL_FACE
    // so steep cheek, temple, ear, hair, and inner-lip triangles never vanish as holes.
    side: THREE.DoubleSide,
    toneMapped: false,
  }));
  mesh.frustumCulled = false;
  mesh.renderOrder = 10;
  const back = createBackMesh(uniforms);
  mesh.add(back.mesh);
  let backPhoto: BackPhoto | null = null;
  let backAlign: BackAlign = DEFAULT_BACK_ALIGN;
  let backDirty = false;
  let frontVerts: Float32Array | null = null;
  let key: object | null = null;
  let builtFrom: object | null = null;
  let lastMaskCanvas: HTMLCanvasElement | null = null;
  let lastMaskVersion = -1;
  let lastHairFieldCanvas: HTMLCanvasElement | null = null;
  let lastHairFieldVersion = -1;
  let lastDepthCanvas: HTMLCanvasElement | null = null;
  let lastDepthVersion = -1;

  return {
    mesh,
    /** Back-view photo that completes the head (null removes it). */
    setBack(photo: BackPhoto | null, align: BackAlign = DEFAULT_BACK_ALIGN) {
      backPhoto = photo;
      backAlign = align;
      backDirty = true;
      uniforms.uSolid.value = photo ? 1 : 0;
    },
    update(f: AnchorMeshFrame, faceDirty = true) {
      const [meshData, sphere, , width, height] = f.geometry;
      if (key !== f.geometryKey || builtFrom !== meshData) {
        key = f.geometryKey;
        builtFrom = meshData;
        const built = buildHeadMeshGeometry(...f.geometry);
        frontVerts = new Float32Array(built.verts);
        backDirty = true;
        const inter = new THREE.InterleavedBuffer(new Float32Array(built.verts), 5);
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.InterleavedBufferAttribute(inter, 3, 0));
        g.setAttribute('aEdgeAlpha', new THREE.InterleavedBufferAttribute(inter, 1, 3));
        g.setAttribute('aOuterMix', new THREE.InterleavedBufferAttribute(inter, 1, 4));
        g.setIndex(new THREE.BufferAttribute(new Uint16Array(built.tris), 1));
        const picked = pickSideViews(f.sideViews);
        for (const [view, attr, uniform] of [
          [picked.left, 'aSideA', uniforms.uSideA], [picked.right, 'aSideB', uniforms.uSideB],
        ] as const) {
          const values = view
            ? sideProjection(built.verts, 5, meshData.verts, view, width, height)
            : new Float32Array((built.verts.length / 5) * 3);
          g.setAttribute(attr, new THREE.BufferAttribute(values, 3));
          uniform.value.dispose();
          uniform.value = data(null, 0);
          if (view) {
            const image = new Image();
            image.onload = () => {
              const t = new THREE.Texture(image);
              t.flipY = false;
              t.generateMipmaps = false;
              t.minFilter = THREE.LinearFilter;
              t.needsUpdate = true;
              uniform.value.dispose();
              uniform.value = t;
            };
            image.src = view.dataUrl;
          } else {
            values.fill(0);
          }
        }
        mesh.geometry.dispose();
        mesh.geometry = g;
        const v = meshData.verts, kx = width / 1000, ky = height / 1000;
        uniforms.uJaw.value.set(v[13 * 3] * kx, v[13 * 3 + 1] * ky, v[152 * 3 + 1] * ky,
          Math.abs(v[291 * 3] - v[61 * 3]) * 0.5 * kx);
        uniforms.uPivot.value.set(sphere.pivotX, sphere.pivotY, sphere.pivotZ);
        uniforms.uVol.value = sphere.rz * 0.15;
        faceDirty = true;
      }
      // headSphere3D mutates the same maskCanvas/hairFieldCanvas in place while bumping
      // version counters, so check versions independently of geometryKey.
      const mVer = f.maskVersion ?? 0;
      if (f.maskCanvas !== lastMaskCanvas || mVer !== lastMaskVersion) {
        lastMaskCanvas = f.maskCanvas;
        backDirty = true;
        lastMaskVersion = mVer;
        uniforms.uMask.value.dispose();
        uniforms.uMask.value = data(f.maskCanvas, 0);
      }
      const hfVer = f.hairFieldVersion ?? 0;
      if (f.hairField !== lastHairFieldCanvas || hfVer !== lastHairFieldVersion) {
        lastHairFieldCanvas = f.hairField;
        lastHairFieldVersion = hfVer;
        uniforms.uHairField.value.dispose();
        uniforms.uHairField.value = data(f.hairField, 0);
      }
      const dVer = f.depthVersion ?? 0;
      if (f.depth !== lastDepthCanvas || dVer !== lastDepthVersion) {
        lastDepthCanvas = f.depth;
        lastDepthVersion = dVer;
        uniforms.uDepth.value.dispose();
        uniforms.uDepth.value = data(f.depth, 133);
      }
      // Match each side photo's skin tone to the portrait (cached once the photo decodes).
      const views = pickSideViews(f.sideViews);
      for (const [view, gain] of [[views.left, uniforms.uGainA], [views.right, uniforms.uGainB]] as const) {
        if (view) gain.value.fromArray(sideColorGain(view, meshData.verts, liveFace, width, height));
      }
      uniforms.uDepthScale.value = f.depth ? sphere.rz * 0.42 * f.depthStrength : 0;
      uniforms.uCrop.value.set(f.crop.x + f.crop.w / 2, f.crop.y + f.crop.h / 2, f.crop.w, f.crop.h);
      uniforms.uRelief.value = f.relief;
      uniforms.uJawOpen.value = Math.max(0, Math.min(1, f.jawOpen || 0));
      fillRotMat3(f.pose.yaw, f.pose.pitch, f.pose.roll, rot);
      uniforms.uRot.value.fromArray(rot); // column-major, as uniformMatrix3fv reads it
      if (faceDirty) face.needsUpdate = true;
      if (backDirty && frontVerts) {
        backDirty = false;
        back.set({
          front: frontVerts, mask: f.maskCanvas, face: liveFace,
          cx: sphere.cx, cy: sphere.cy, rx: sphere.rx, ry: sphere.ry, rz: sphere.rz, relief: f.relief,
        }, backPhoto, backAlign);
      }
    },
    dispose() {
      back.dispose();
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
      [face, uniforms.uSideA.value, uniforms.uSideB.value, uniforms.uMask.value, uniforms.uHairField.value, uniforms.uDepth.value].forEach((t) => t.dispose());
    },
  };
}
