// The anchor editor's head mesh as a real Three.js object: same vertices, rings, relief,
// hair-volume / depth offsets, jaw recession, pivot and yaw/pitch/roll matrix as
// headFaceMesh3D. Geometry is normalised to the head crop, so the panel's scale applies.
// Photographic hair keeps the editor mesh; optional grooms receive their own secondary motion.
import * as THREE from 'three';
import { createBackMesh, DEFAULT_BACK_ALIGN, type BackAlign, type BackPhoto } from './backShell';
import { fitView } from '../core/sideDepth';
import { sideColorGain } from '../player/lib/renderer/sideTextures';
import { pickSideViews, type SideView } from '../core/sideViews';
import { buildHeadMeshGeometry, fillRotMat3 } from '../player/lib/renderer/headFaceMesh3D';
import type { HairHeadBounds } from './hairStrandEngine';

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
#ifdef JAW_BRIDGE
attribute vec3 aNeck;
varying float vBlend;
#endif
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
#ifdef JAW_BRIDGE
  float t = uv.y;
  vBlend = smoothstep(0.0, 1.0, t);
  // Recede under the mandible before running down the neck.
  local.xz = mix(local.xz, aNeck.xz, vBlend);
  local.y = mix(local.y, aNeck.y, t * t * (2.0 - t));
  uv0.y -= (0.004 + 0.012 * t) * uCrop.w / uSize;
#endif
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
uniform sampler2D uHairMask;
uniform float uHideHair;
#ifdef JAW_BRIDGE
uniform vec3 uSkin;
varying float vBlend;
#endif
varying vec3 vSideA, vSideB;
varying float vTurn;
varying vec2 vUv;
varying float vEdge, vOuter, vShade;
void main() {
  vec4 col = texture2D(uFace, vUv);
#ifdef JAW_BRIDGE
  float fade = smoothstep(0.62, 1.0, vBlend);
  vec3 surface = mix(pow(col.rgb, vec3(2.2)), uSkin, max(vBlend, 1.0 - col.a));
  float occlusion = 1.0 - 0.18 * sin(vBlend * 3.14159);
  gl_FragColor = vec4(pow(surface * occlusion, vec3(1.0 / 2.2)) * vShade, vEdge * (1.0 - fade));
  return;
#endif
  float mask = smoothstep(0.10, 0.74, texture2D(uMask, vUv).a);
  float edgeAlpha = mix(mix(1.0, mask, vOuter) * vEdge, 1.0, uSolid);
  float alpha = col.a * edgeAlpha;
  alpha *= 1.0 - uHideHair * texture2D(uHairMask, vUv).a;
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

export function createAnchorMesh(liveFace: HTMLCanvasElement, neck?: THREE.SkinnedMesh) {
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
    uHairMask: { value: data(null, 0) }, uHideHair: { value: 0 },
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
  const grid = neck?.geometry.userData.neckGrid;
  const bridge = grid && neck && neck.material instanceof THREE.MeshStandardMaterial
    ? new THREE.Mesh(new THREE.BufferGeometry(), new THREE.ShaderMaterial({
      uniforms: { ...uniforms, uSkin: { value: neck.material.color } },
      defines: { JAW_BRIDGE: 1 }, vertexShader: VERT, fragmentShader: FRAG,
      transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
    })) : null;
  if (bridge) {
    bridge.visible = false;
    bridge.frustumCulled = false;
    bridge.renderOrder = 9;
    mesh.add(bridge);
  }
  const rows = 7;
  let columns = 0;
  const inverse = new THREE.Matrix4(), point = new THREE.Vector3(), next = new THREE.Vector3();
  const turn = new THREE.Quaternion(), neutral = new THREE.Quaternion(), basis = new THREE.Matrix4();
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
  let lastHairMask: object | null = null;
  const sphereCenter = new THREE.Vector3();
  const sphereRadii = new THREE.Vector3(1, 1, 1);
  const hairTransform = new THREE.Matrix4(), hairBasis = new THREE.Matrix4();

  return {
    mesh,
    setPhotoHair(enabled: boolean, mask: { width: number; height: number; alpha: ArrayLike<number> } | null) {
      uniforms.uHideHair.value = !enabled && mask ? 1 : 0;
      if (mask === lastHairMask) return;
      lastHairMask = mask;
      uniforms.uHairMask.value.dispose();
      if (!mask) {
        uniforms.uHairMask.value = data(null, 0);
        return;
      }
      const canvas = document.createElement('canvas');
      canvas.width = mask.width;
      canvas.height = mask.height;
      const ctx = canvas.getContext('2d')!;
      const img = ctx.createImageData(mask.width, mask.height);
      for (let i = 0; i < mask.alpha.length; i++) img.data[i * 4 + 3] = mask.alpha[i];
      ctx.putImageData(img, 0, 0);
      uniforms.uHairMask.value = data(canvas, 0);
    },
    syncHair(group: THREE.Group, target: HairHeadBounds) {
      const crop = uniforms.uCrop.value, pivot = uniforms.uPivot.value;
      // Groom vertices use rest head bounds; the face turn lives in the shader.
      hairTransform.makeScale(1 / crop.z, -1 / crop.w, 1 / crop.z);
      hairTransform.multiply(hairBasis.makeTranslation(pivot.x - crop.x, pivot.y - crop.y, 0));
      hairTransform.multiply(hairBasis.setFromMatrix3(uniforms.uRot.value));
      hairTransform.multiply(hairBasis.makeTranslation(sphereCenter.x - pivot.x, sphereCenter.y - pivot.y, 0));
      hairTransform.multiply(hairBasis.makeScale(2 * sphereRadii.x / target.width,
        -2 * sphereRadii.y / target.height, 2 * sphereRadii.z / target.depth));
      hairTransform.multiply(hairBasis.makeTranslation(-target.centerX, -(target.minY + target.maxY) / 2, -target.centerZ));
      group.matrixAutoUpdate = false;
      group.matrix.copy(hairTransform);
      group.matrixWorldNeedsUpdate = true;
    },
    // The shader already turns the face. Move the neck pivot but cancel its
    // extra rotation on the head frame so the face never gets a double turn.
    followNeck(bone: THREE.Bone, head: THREE.Bone) {
      if (!bridge || !columns) return;
      turn.setFromRotationMatrix(basis.setFromMatrix3(uniforms.uRot.value)).normalize();
      turn.x *= -1;
      turn.z *= -1;
      turn.slerp(neutral, 0.6);
      bone.quaternion.multiply(turn);
      head.quaternion.premultiply(turn.invert());
    },
    syncBridge() {
      if (!bridge || !columns || !neck) return;
      mesh.updateWorldMatrix(true, false);
      neck.updateMatrixWorld(true);
      inverse.copy(mesh.matrixWorld).invert().multiply(neck.matrixWorld);
      const dest = bridge.geometry.getAttribute('aNeck');
      const pos = neck.geometry.getAttribute('position');
      const row = Math.round(grid.heightSegs * 0.61) * (grid.radialSegs + 1);
      for (let c = 0; c < columns; c++) {
        const u = c / (columns - 1);
        const arc = grid.radialSegs * (0.5 - u * 0.5);
        const i = row + Math.floor(arc);
        point.fromBufferAttribute(pos, i);
        next.fromBufferAttribute(pos, i + 1);
        neck.applyBoneTransform(i, point);
        neck.applyBoneTransform(i + 1, next);
        point.lerp(next, arc % 1).applyMatrix4(inverse);
        for (let r = 0; r <= rows; r++) dest.setXYZ(r * columns + c, point.x, point.y, point.z);
      }
      dest.needsUpdate = true;
      bridge.visible = true;
    },
    /** Back-view photo that completes the head (null removes it). */
    setBack(photo: BackPhoto | null, align: BackAlign = DEFAULT_BACK_ALIGN) {
      backPhoto = photo;
      backAlign = align;
      backDirty = true;
      uniforms.uSolid.value = photo ? 1 : 0;
    },
    update(f: AnchorMeshFrame, faceDirty = true) {
      const [meshData, sphere, , width, height] = f.geometry;
      sphereCenter.set(sphere.cx, sphere.cy, sphere.pivotZ);
      sphereRadii.set(sphere.rx, sphere.ry, sphere.rz);
      if (key !== f.geometryKey || builtFrom !== meshData) {
        key = f.geometryKey;
        builtFrom = meshData;
        const built = buildHeadMeshGeometry(...f.geometry);
        if (bridge) {
          bridge.visible = false;
          bridge.geometry.dispose();
          const strip = bridge.geometry = new THREE.BufferGeometry();
          columns = built.jawIds.length;
          const count = (rows + 1) * columns;
          const positions = new Float32Array(count * 3), uv = new Float32Array(count * 2);
          const alpha = new Float32Array(count), indices: number[] = [];
          for (let r = 0; r <= rows; r++) {
            for (let c = 0; c < columns; c++) {
              const k = r * columns + c, j = built.jawIds[c] * 5;
              positions.set(built.verts.subarray(j, j + 3), k * 3);
              uv[k * 2 + 1] = r / rows;
              alpha[k] = c === 0 || c === columns - 1 ? 1 - r / rows : 1;
              if (r && c) indices.push(k - columns - 1, k - 1, k, k - columns - 1, k, k - columns);
            }
          }
          strip.setIndex(indices);
          strip.setAttribute('position', new THREE.BufferAttribute(positions, 3));
          strip.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
          strip.setAttribute('aEdgeAlpha', new THREE.BufferAttribute(alpha, 1));
          strip.setAttribute('aOuterMix', new THREE.BufferAttribute(new Float32Array(count), 1));
          strip.setAttribute('aNeck', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
        }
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
      bridge?.geometry.dispose();
      (bridge?.material as THREE.Material | undefined)?.dispose();
      back.dispose();
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
      [face, uniforms.uSideA.value, uniforms.uSideB.value, uniforms.uMask.value, uniforms.uHairField.value, uniforms.uDepth.value, uniforms.uHairMask.value].forEach((t) => t.dispose());
    },
  };
}
