import * as THREE from 'three';
import type { HairCardAtlas } from './hairCardAtlas';

/**
 * Dual-lobe Kajiya-Kay / Marschner-inspired anisotropic hair shader material.
 *
 * Unlike standard isotropic PBR plastic materials, real hair fibers scatter
 * light along the strand tangent (root -> tip), producing:
 *   1. Crisp shifted white primary highlight (R lobe — the silky "angel ring").
 *   2. Wider warm hair-tinted secondary highlight (TRT internal scatter lobe).
 *   3. Wrapped diffuse + backlit rim translucency through wispy tips.
 *   4. Per-strand shift noise so neighboring hairs shimmer independently.
 *   5. Root-to-tip ambient occlusion so roots nestle deeply into the scalp.
 */

export interface HairShaderOptions {
  atlas: HairCardAtlas;
  /** Primary hair tint color (hex). */
  color: string;
  /** Anisotropic sheen strength (0..1.5, default 0.85). */
  sheen?: number;
  /** Pass type: 'cutout' renders dense depth-writing inner cards; 'wispy' renders feathered outer flyaways. */
  pass: 'cutout' | 'wispy';
  /** Alpha cutout threshold for 'cutout' pass (default 0.34). */
  alphaTest?: number;
  /** Subtle live wind/gravity sway amplitude (default 0.008). */
  swayAmp?: number;
  skull?: { center: THREE.Vector3; radii: THREE.Vector3 };
}

export interface HairShaderMaterialHandle {
  material: THREE.ShaderMaterial;
  setColor: (hex: string) => void;
  setSheen: (sheen: number) => void;
  setSway: (timeSec: number, amp?: number) => void;
  setMotion: (pitch: number, yaw: number, roll: number) => void;
  setClearance: (value: HairClearance | null) => void;
}

export interface HairClearance {
  neck: [THREE.Vector3, THREE.Vector3, number];
  shoulders: [THREE.Vector3, THREE.Vector3, number];
}

const VERTEX_SHADER = /* glsl */ `
  attribute vec3 aTangent;
  attribute vec3 aColor;
  attribute float aTipWeight;

  uniform float uSwayTime;
  uniform float uSwayAmp;
  uniform vec3 uMotion, uSkullCenter, uSkullRadii;
  uniform vec4 uNeckStart, uNeckEnd, uShoulderStart, uShoulderEnd;

  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying vec3 vWorldTangent;
  varying vec3 vTint;
  varying float vTip;

  vec3 outsideCapsule(vec3 p, vec4 start, vec4 end) {
    if (start.w <= 0.0) return p;
    vec3 axis = end.xyz - start.xyz;
    vec3 nearest = start.xyz + axis * clamp(dot(p - start.xyz, axis) / max(dot(axis, axis), 0.000001), 0.0, 1.0);
    vec3 d = p - nearest;
    float distance = length(d);
    if (distance >= start.w) return p;
    vec3 direction = distance > 0.00001 ? d / distance : vec3(0.0, 0.0, -1.0);
    return nearest + direction * start.w;
  }

  void main() {
    vUv = uv;
    vTint = aColor;
    vTip = aTipWeight;

    vec3 pos = position;
    vec3 offset = position - uSkullCenter;
    float tip = aTipWeight * aTipWeight;
    pos += cross(uMotion, offset) * tip;
    // Ultra-lightweight natural tip breeze (zero CPU overhead in render loop).
    if (uSwayAmp > 0.0001 && aTipWeight > 0.01) {
      float phase = position.x * 18.0 + position.y * 9.0 + position.z * 14.0;
      float sw = sin(uSwayTime * 1.4 + phase) * 0.65 + sin(uSwayTime * 2.7 + phase * 1.9) * 0.35;
      float w = aTipWeight * aTipWeight;
      pos.x += sw * uSwayAmp * w;
      pos.z += cos(uSwayTime * 1.1 + phase * 0.8) * uSwayAmp * 0.55 * w;
    }
    if (aTipWeight > 0.01) {
      vec3 q = (pos - uSkullCenter) / uSkullRadii;
      float radius = length(q);
      if (radius > 0.0001 && radius < 1.015) {
        pos = uSkullCenter + q / radius * uSkullRadii * 1.015;
      }
    }

    vec4 worldPos = modelMatrix * vec4(pos, 1.0);
    if (aTipWeight > 0.05) {
      worldPos.xyz = outsideCapsule(worldPos.xyz, uShoulderStart, uShoulderEnd);
      worldPos.xyz = outsideCapsule(worldPos.xyz, uNeckStart, uNeckEnd);
    }
    vWorldPos = worldPos.xyz;
    mat3 worldMat3 = mat3(modelMatrix);
    vWorldNormal = normalize(worldMat3 * normal);
    vWorldTangent = normalize(worldMat3 * aTangent);

    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D uAlbedoMap;
  uniform sampler2D uNormalMap;
  uniform sampler2D uDataMap;

  uniform vec3 uBaseColor;
  uniform vec3 uSpecColor1;
  uniform vec3 uSpecColor2;
  uniform vec3 uLightDir;
  uniform vec3 uLightColor;
  uniform vec3 uAmbientSky;
  uniform vec3 uAmbientGround;
  uniform vec3 uRimColor;
  uniform float uSheen;
  uniform float uAlphaTest;
  uniform float uIsCutout;

  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying vec3 vWorldTangent;
  varying vec3 vTint;
  varying float vTip;

  // Kajiya-Kay anisotropic specular highlight term.
  float strandSpecular(vec3 tangent, vec3 viewDir, vec3 lightDir, float exponent) {
    vec3 h = normalize(lightDir + viewDir);
    float dotTH = dot(tangent, h);
    float sinTH = sqrt(max(0.0, 1.0 - dotTH * dotTH));
    float dirAtten = smoothstep(-1.0, 0.0, dotTH);
    return dirAtten * pow(sinTH, exponent);
  }

  // Shift strand tangent along the surface normal (produces dual-lobe angel ring).
  vec3 shiftTangent(vec3 tangent, vec3 normal, float shift) {
    return normalize(tangent + normal * shift);
  }

  void main() {
    vec4 dataSample = texture2D(uDataMap, vUv);
    float alpha = dataSample.a;

    if (uIsCutout > 0.5) {
      if (alpha < uAlphaTest) discard;
    } else {
      // Discard ultra-faint edge texels that otherwise look like pale cobwebs.
      if (alpha < 0.16) discard;
    }

    vec3 albedoTex = texture2D(uAlbedoMap, vUv).rgb;
    vec3 nMap = texture2D(uNormalMap, vUv).rgb * 2.0 - 1.0;

    float rootToTip = dataSample.r;
    float strandShift = dataSample.g - 0.5; // -0.5..0.5
    float cavityAO = dataSample.b;

    vec3 N = normalize(vWorldNormal);
    if (!gl_FrontFacing) N = -N;
    vec3 T = normalize(vWorldTangent - N * dot(vWorldTangent, N));
    vec3 B = normalize(cross(N, T));

    // Perturb geometric normal with cylindrical micro-strand relief.
    vec3 microN = normalize(N + B * nMap.x * 0.60 + T * nMap.y * 0.20);

    vec3 V = normalize(cameraPosition - vWorldPos);
    vec3 L = normalize(uLightDir);

    // Combine sampled per-lock color tint with master hair color.
    vec3 hairColor = uBaseColor * vTint * albedoTex;
    // Deepen roots softly & keep mid/tips lush.
    float rootGrad = mix(0.58, 1.04, smoothstep(0.0, 0.34, rootToTip));
    hairColor *= rootGrad * mix(0.70, 1.02, cavityAO);

    // Measure hair darkness so dark/black hair gets a realistic soft sheen
    // instead of blowing out into pure white/silver threads in linear space!
    float baseLuma = dot(uBaseColor, vec3(0.299, 0.587, 0.114));
    float specScale = mix(0.14, 0.55, clamp(sqrt(max(0.0, baseLuma)), 0.0, 1.0));

    // Broad wrapped diffuse gives dry, soft, matte volume (never wet plastic sheen).
    float NdotL = dot(microN, L);
    float wrapDiffuse = clamp((NdotL + 0.52) / 1.52, 0.0, 1.0);
    float hemi = microN.y * 0.5 + 0.5;
    vec3 ambient = mix(uAmbientGround, uAmbientSky, hemi) * (0.56 + 0.44 * cavityAO);

    // Subtle backlight subsurface translucency tinted strictly by hair color.
    float backScatter = pow(clamp(dot(V, -L), 0.0, 1.0), 3.4) * (0.18 + 0.82 * vTip);

    // Soft dry-matte dual-lobe highlights (broader lobe + lower wet sharpness).
    float shiftJitter = strandShift * 0.22;
    vec3 t1 = shiftTangent(T, microN, -0.08 + shiftJitter);
    vec3 t2 = shiftTangent(T, microN, 0.12 + shiftJitter * 1.15);

    float spec1 = strandSpecular(t1, V, L, 44.0) * (0.45 + 0.55 * cavityAO);
    float spec2 = strandSpecular(t2, V, L, 18.0) * (0.42 + 0.58 * cavityAO);
    float sheenMask = smoothstep(0.08, 0.30, rootToTip) * (1.0 - smoothstep(0.84, 1.0, rootToTip) * 0.60);

    // Keep specular tinted naturally by hair color so black hair looks rich matte, never wet white.
    vec3 tintedSpec1 = mix(uBaseColor * 2.0 + vec3(0.03), uSpecColor1, 0.20);
    vec3 diffuseCol = hairColor * (ambient + uLightColor * wrapDiffuse * 0.92);
    vec3 specCol = (tintedSpec1 * spec1 * 0.28 * specScale + uSpecColor2 * hairColor * spec2 * 0.65) * uSheen * sheenMask;

    // Gentle hair-tinted grazing rim defines silhouette without bright white outlines.
    float rim = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 4.0);
    vec3 rimTint = mix(hairColor * 1.35, uRimColor * specScale, 0.18);
    vec3 rimCol = rimTint * rim * 0.24 + hairColor * backScatter * 0.28;

    vec3 finalRgb = diffuseCol + specCol + rimCol;
    float outAlpha = uIsCutout > 0.5 ? 1.0 : smoothstep(0.18, 0.80, alpha) * 0.92;

    gl_FragColor = vec4(finalRgb, outAlpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function createHairShaderMaterial(opts: HairShaderOptions): HairShaderMaterialHandle {
  const baseCol = new THREE.Color(opts.color);
  // Warm secondary highlight shifts slightly lighter/warmer than base hair tint.
  const spec2Col = baseCol.clone().lerp(new THREE.Color('#fff3df'), 0.28);
  const sheen = opts.sheen ?? 0.35;
  const isCutout = opts.pass === 'cutout';

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uAlbedoMap: { value: opts.atlas.albedoMap },
      uNormalMap: { value: opts.atlas.normalMap },
      uDataMap: { value: opts.atlas.dataMap },
      uBaseColor: { value: baseCol },
      uSpecColor1: { value: new THREE.Color('#eaeef6') },
      uSpecColor2: { value: spec2Col },
      uLightDir: { value: new THREE.Vector3(0.45, 0.72, 0.65).normalize() },
      uLightColor: { value: new THREE.Color('#fff8ee') },
      uAmbientSky: { value: new THREE.Color('#cfd8e6') },
      uAmbientGround: { value: new THREE.Color('#3b404d') },
      uRimColor: { value: new THREE.Color('#c8d4e6') },
      uSheen: { value: sheen },
      uAlphaTest: { value: opts.alphaTest ?? 0.32 },
      uIsCutout: { value: isCutout ? 1.0 : 0.0 },
      uSwayTime: { value: 0 },
      uSwayAmp: { value: opts.swayAmp ?? 0.008 },
      uMotion: { value: new THREE.Vector3() },
      uSkullCenter: { value: opts.skull?.center.clone() ?? new THREE.Vector3() },
      uSkullRadii: { value: opts.skull?.radii.clone() ?? new THREE.Vector3(0.0001, 0.0001, 0.0001) },
      uNeckStart: { value: new THREE.Vector4() }, uNeckEnd: { value: new THREE.Vector4() },
      uShoulderStart: { value: new THREE.Vector4() }, uShoulderEnd: { value: new THREE.Vector4() },
    },
    vertexShader: VERTEX_SHADER,
    fragmentShader: FRAGMENT_SHADER,
    side: THREE.DoubleSide,
    transparent: !isCutout,
    depthWrite: isCutout,
    depthTest: true,
  });

  return {
    material,
    setColor: (hex: string) => {
      const c = new THREE.Color(hex);
      material.uniforms.uBaseColor.value.copy(c);
      material.uniforms.uSpecColor2.value.copy(c).lerp(new THREE.Color('#fff3df'), 0.35);
    },
    setSheen: (val: number) => {
      material.uniforms.uSheen.value = val;
    },
    setSway: (timeSec: number, amp?: number) => {
      material.uniforms.uSwayTime.value = timeSec;
      if (amp !== undefined) material.uniforms.uSwayAmp.value = amp;
    },
    setMotion: (pitch, yaw, roll) => {
      material.uniforms.uMotion.value.set(pitch, yaw, roll);
    },
    setClearance: (value) => {
      for (const [pair, start, end] of [
        [value?.neck, material.uniforms.uNeckStart.value, material.uniforms.uNeckEnd.value],
        [value?.shoulders, material.uniforms.uShoulderStart.value, material.uniforms.uShoulderEnd.value],
      ] as const) {
        if (pair) {
          start.set(pair[0].x, pair[0].y, pair[0].z, pair[2]);
          end.set(pair[1].x, pair[1].y, pair[1].z, pair[2]);
        } else {
          start.w = end.w = 0;
        }
      }
    },
  };
}
