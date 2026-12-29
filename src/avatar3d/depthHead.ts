import * as THREE from 'three';
import type { FaceLandmarks } from '../core/types';
import {
  getDepthMapRaster,
  sampleDepthMap01,
  type DepthMapRaster,
} from '../player/lib/renderer/depthMap';
import { FACE_MESH_TRIANGLES } from '../player/lib/renderer/faceMeshTopology';
import { getOrCreateDefaultFaceVerts } from './faceOnModel';
import type { BodyProportions, PhotoColors } from './proceduralBody';

const DEPTH_RES = 256;
const INV_255 = 1 / 255;

let _syntheticRaster: DepthMapRaster | null = null;
let _syntheticKey = '';

/**
 * Synthesizes a smooth 256x256 depth raster from 468 3D MediaPipe landmarks
 * and facial contour bounds when Depth Anything V2 neural depth is not yet generated.
 * This guarantees an instant, organic 3D depth field with zero network delay.
 */
export function synthesizeDepthRasterFromLandmarks(
  landmarks: FaceLandmarks,
  portraitCanvas?: HTMLCanvasElement | null,
): DepthMapRaster {
  const verts = getOrCreateDefaultFaceVerts(landmarks);
  const vHash = `${verts[0]}_${verts[1]}_${verts[4 * 3 + 2]}_${verts[152 * 3]}_${verts[33 * 3]}`;
  if (_syntheticRaster && _syntheticKey === vHash) {
    return _syntheticRaster;
  }

  const values = new Float32Array(DEPTH_RES * DEPTH_RES);
  // Default background depth ~0.20 (farthest behind head)
  values.fill(0.20);

  // 1. Rasterize 3D face mesh triangles into 256x256 depth grid
  // Find depth range from landmark verts
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < 468; i++) {
    const z = verts[i * 3 + 2];
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }
  const zRange = Math.max(1, maxZ - minZ);

  // Normalize landmark Z to [0.42..0.96] so face features protrude naturally from background
  const normZ = (z: number) => 0.44 + ((z - minZ) / zRange) * 0.52;

  // Triangles rasterization with barycentric coordinates
  const scale = (DEPTH_RES - 1) / 1000;
  for (let t = 0; t < FACE_MESH_TRIANGLES.length; t += 3) {
    const i0 = FACE_MESH_TRIANGLES[t];
    const i1 = FACE_MESH_TRIANGLES[t + 1];
    const i2 = FACE_MESH_TRIANGLES[t + 2];

    const x0 = verts[i0 * 3] * scale;
    const y0 = verts[i0 * 3 + 1] * scale;
    const z0 = normZ(verts[i0 * 3 + 2]);

    const x1 = verts[i1 * 3] * scale;
    const y1 = verts[i1 * 3 + 1] * scale;
    const z1 = normZ(verts[i1 * 3 + 2]);

    const x2 = verts[i2 * 3] * scale;
    const y2 = verts[i2 * 3 + 1] * scale;
    const z2 = normZ(verts[i2 * 3 + 2]);

    const minX = Math.max(0, Math.floor(Math.min(x0, x1, x2)));
    const maxX = Math.min(DEPTH_RES - 1, Math.ceil(Math.max(x0, x1, x2)));
    const minY = Math.max(0, Math.floor(Math.min(y0, y1, y2)));
    const maxY = Math.min(DEPTH_RES - 1, Math.ceil(Math.max(y0, y1, y2)));

    const denom = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2);
    if (Math.abs(denom) < 1e-5) continue;
    const invDenom = 1 / denom;

    for (let py = minY; py <= maxY; py++) {
      const row = py * DEPTH_RES;
      for (let px = minX; px <= maxX; px++) {
        const w0 = ((y1 - y2) * (px - x2) + (x2 - x1) * (py - y2)) * invDenom;
        const w1 = ((y2 - y0) * (px - x2) + (x0 - x2) * (py - y2)) * invDenom;
        const w2 = 1 - w0 - w1;
        if (w0 >= -0.01 && w1 >= -0.01 && w2 >= -0.01) {
          const depth = w0 * z0 + w1 * z1 + w2 * z2;
          const idx = row + px;
          if (depth > values[idx]) {
            values[idx] = depth;
          }
        }
      }
    }
  }

  // 2. Smooth the depth field outward towards head perimeter
  const smoothed = new Float32Array(DEPTH_RES * DEPTH_RES);
  for (let y = 0; y < DEPTH_RES; y++) {
    const y0 = Math.max(0, y - 1);
    const y1 = Math.min(DEPTH_RES - 1, y + 1);
    for (let x = 0; x < DEPTH_RES; x++) {
      const x0 = Math.max(0, x - 1);
      const x1 = Math.min(DEPTH_RES - 1, x + 1);
      let sum = 0;
      let count = 0;
      for (let ny = y0; ny <= y1; ny++) {
        const r = ny * DEPTH_RES;
        for (let nx = x0; nx <= x1; nx++) {
          sum += values[r + nx];
          count++;
        }
      }
      smoothed[y * DEPTH_RES + x] = sum / count;
    }
  }

  // 3. Create canvas representation
  const canvas = document.createElement('canvas');
  canvas.width = DEPTH_RES;
  canvas.height = DEPTH_RES;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const imgData = ctx.createImageData(DEPTH_RES, DEPTH_RES);
    const d = imgData.data;
    for (let i = 0; i < DEPTH_RES * DEPTH_RES; i++) {
      const g = Math.max(0, Math.min(255, Math.round(smoothed[i] * 255)));
      const p = i * 4;
      d[p] = g;
      d[p + 1] = g;
      d[p + 2] = g;
      d[p + 3] = 255;
    }
    ctx.putImageData(imgData, 0, 0);
  }

  _syntheticKey = vHash;
  _syntheticRaster = {
    width: DEPTH_RES,
    height: DEPTH_RES,
    version: 1,
    values: smoothed,
    canvas,
  };
  return _syntheticRaster;
}

/**
 * Resolves the active depth map raster: prefers Depth Anything V2 if generated,
 * or synthesizes from 3D landmarks if not yet generated.
 */
export function resolveDepthMapRaster(
  landmarks: FaceLandmarks,
  portraitCanvas?: HTMLCanvasElement | null,
): DepthMapRaster {
  const fromStore = getDepthMapRaster(landmarks);
  if (fromStore) {
    return fromStore;
  }
  return synthesizeDepthRasterFromLandmarks(landmarks, portraitCanvas);
}

/**
 * Build a 3D Head model sculpted by the depth map.
 * The front face reflects the depth contours of the portrait (nose bridge, eye sockets,
 * cheekbones, jawline, chin), and the back forms a natural anatomical cranium.
 */
export function buildDepthSculptedHead(
  p: BodyProportions,
  c: PhotoColors,
  depthRaster: DepthMapRaster | null,
  landmarks: FaceLandmarks,
): {
  headGroup: THREE.Group;
  skullMesh: THREE.Mesh;
  hairMesh: THREE.Mesh;
  headBox: THREE.Box3;
} {
  const headGroup = new THREE.Group();
  const headW = p.headW;
  const headH = p.headH;
  const headD = p.headW * 1.15;
  const centerY = p.headH * 0.32;

  // Latitude and Longitude resolution
  const nLat = 38;
  const nLon = 48;
  const numVerts = (nLat + 1) * (nLon + 1);
  const positions = new Float32Array(numVerts * 3);
  const uvs = new Float32Array(numVerts * 2);
  const indices: number[] = [];

  let vIdx = 0;
  for (let j = 0; j <= nLat; j++) {
    const phi = (j / nLat) * Math.PI; // 0 at top crown, PI at neck
    const sinPhi = Math.sin(phi);
    const cosPhi = Math.cos(phi);

    for (let i = 0; i <= nLon; i++) {
      const theta = (i / nLon) * Math.PI * 2; // 0 = front +Z, PI/2 = right, PI = back -Z
      const cosTheta = Math.cos(theta);
      const sinTheta = Math.sin(theta);

      // Base anatomical skull ellipsoid:
      let x = sinPhi * sinTheta * (headW * 0.5);
      let y = cosPhi * (headH * 0.5) + centerY;
      let z = sinPhi * cosTheta * (headD * 0.5);

      // Front facial region (cosTheta > -0.15) displaced by the depth map:
      if (cosTheta > -0.15 && depthRaster && sinPhi > 0.08) {
        // Map (x, y) to normalized UV space of portrait
        const uNorm = Math.max(0, Math.min(1, 0.5 + x / (headW * 1.1)));
        const vNorm = Math.max(0, Math.min(1, 0.5 - (y - centerY) / (headH * 1.05)));

        const depth = sampleDepthMap01(depthRaster, uNorm * 1000, vNorm * 1000, 1000, 1000);
        // Face weight falloff towards sides and crown
        const frontWeight = Math.max(0, Math.min(1, (cosTheta + 0.15) / 1.15)) * Math.pow(sinPhi, 0.7);

        // Displace Z forward/backward based on relative depth
        const depthDisplacement = (depth - 0.46) * (headD * 0.42) * frontWeight;
        z += depthDisplacement;
      }

      positions[vIdx * 3] = x;
      positions[vIdx * 3 + 1] = y;
      positions[vIdx * 3 + 2] = z;

      uvs[vIdx * 2] = i / nLon;
      uvs[vIdx * 2 + 1] = 1 - j / nLat;
      vIdx++;
    }
  }

  // Indices
  for (let j = 0; j < nLat; j++) {
    for (let i = 0; i < nLon; i++) {
      const a = j * (nLon + 1) + i;
      const b = (j + 1) * (nLon + 1) + i;
      const c = (j + 1) * (nLon + 1) + (i + 1);
      const d = j * (nLon + 1) + (i + 1);
      indices.push(a, b, d);
      indices.push(b, c, d);
    }
  }

  const skullGeo = new THREE.BufferGeometry();
  skullGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  skullGeo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  skullGeo.setIndex(indices);
  skullGeo.computeVertexNormals();

  const skullMat = new THREE.MeshStandardMaterial({
    color: c.skin,
    roughness: 0.82,
    metalness: 0.02,
  });
  const skullMesh = new THREE.Mesh(skullGeo, skullMat);
  headGroup.add(skullMesh);

  // Sculpted hair cap covering the crown, temples, and occipital vault
  const hairGeo = new THREE.SphereGeometry(
    headW * 0.525,
    36,
    22,
    0,
    Math.PI * 2,
    0,
    Math.PI * 0.62,
  );
  hairGeo.scale(1, headH / headW, headD / headW);
  const hairMat = new THREE.MeshStandardMaterial({
    color: c.hair,
    roughness: 0.88,
    metalness: 0.04,
  });
  const hairMesh = new THREE.Mesh(hairGeo, hairMat);
  hairMesh.position.set(0, centerY + headH * 0.03, -headD * 0.04);
  hairMesh.rotation.x = -0.20;
  headGroup.add(hairMesh);

  const headBox = new THREE.Box3(
    new THREE.Vector3(-headW * 0.55, centerY - headH * 0.55, -headD * 0.55),
    new THREE.Vector3(headW * 0.55, centerY + headH * 0.55, headD * 0.65),
  );

  return {
    headGroup,
    skullMesh,
    hairMesh,
    headBox,
  };
}
