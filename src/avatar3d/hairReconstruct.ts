import * as THREE from 'three';
import type { FaceLandmarks } from '../core/types';

/**
 * Hairstyle reconstruction for the 3D head.
 *
 * The photo's own hair is measured — MediaPipe head/hair segmentation mask
 * (saved by autofit in `headSphere.meshData.hairMaskDataUrl`, or the painted
 * hair-region mask) plus the hair anchors — into a small profile: length
 * below the chin, volume/width, fringe (bangs) depth, parting offset and
 * side-lock length. A parametric hair shell is then built around the 3D
 * head from that profile: crown volume, fringe across the forehead, side
 * locks in front of the ears and a back panel that falls to the measured
 * length, strand-shaded with the sampled hair colour. It is a
 * silhouette-matched reconstruction, not strand-level capture: the back is
 * inferred from the visible length because a frontal photo never shows it.
 */

export interface HairstyleProfile {
  /** Hair tip depth below the chin, in face heights (-0.35 short .. 1.8 long). */
  length: number;
  /** 0 flat .. 1 very voluminous (width beyond the face). */
  volume: number;
  /** Hair width / face width. */
  widthRatio: number;
  /** Crown height above the hairline, in face heights. */
  topRatio: number;
  /** 0 no fringe (hairline exposed) .. 1 bangs reaching the brows. */
  fringe: number;
  /** -1 parted/swept to the subject's left .. 1 to the right, 0 centre. */
  parting: number;
  /** Side locks in front of the ears, 0 none .. 1 to the jaw or below. */
  sideLock: number;
  /** Sampled hair colour (hex). */
  color: string;
  /** Human label, e.g. "长发 · 刘海". */
  style: string;
  /** What the measurement came from. */
  source: '分割蒙版' | '发型锚点' | '默认';
}

export interface HairMaskAlpha {
  width: number;
  height: number;
  /** Alpha channel, row-major, length width*height. Full-portrait 0..1000 space. */
  alpha: ArrayLike<number>;
  /** True when the mask is hair-only (painted region); false for head+hair. */
  hairOnly?: boolean;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

interface FaceBox { cx: number; top: number; chin: number; eyeY: number; w: number; h: number }

function faceBox(lm: FaceLandmarks): FaceBox {
  const v = lm.headSphere?.meshData?.verts;
  if (v && v.length >= 468 * 3) {
    const left = v[234 * 3], right = v[454 * 3];
    const top = v[10 * 3 + 1], chin = v[152 * 3 + 1];
    if (Math.abs(right - left) > 20 && chin - top > 20) {
      return {
        cx: (left + right) / 2, top, chin,
        eyeY: (lm.leftEye.y + lm.rightEye.y) / 2,
        w: Math.abs(right - left), h: chin - top,
      };
    }
  }
  const eyeY = (lm.leftEye.y + lm.rightEye.y) / 2;
  const top = lm.faceTop?.y ?? eyeY - (lm.chinBottom.y - eyeY) * 0.75;
  const w = Math.abs((lm.faceCheekRight?.x ?? lm.rightEye.x + 60) - (lm.faceCheekLeft?.x ?? lm.leftEye.x - 60));
  return { cx: (lm.leftEye.x + lm.rightEye.x) / 2, top, chin: lm.chinBottom.y, eyeY, w: Math.max(40, w), h: Math.max(40, lm.chinBottom.y - top) };
}

function styleLabel(p: Omit<HairstyleProfile, 'style' | 'source' | 'color'>): string {
  const len = p.length < -0.12 ? '短发' : p.length < 0.22 ? '齐耳/波波头' : p.length < 0.75 ? '齐肩发' : '长发';
  const fringe = p.fringe > 0.55 ? ' · 刘海' : p.fringe > 0.28 ? ' · 碎刘海' : '';
  const part = Math.abs(p.parting) > 0.35 ? (p.parting > 0 ? ' · 侧分' : ' · 侧分') : '';
  const vol = p.volume > 0.62 ? ' · 蓬松' : '';
  return len + fringe + part + vol;
}

/**
 * Measure the hairstyle from the segmentation mask when available, else
 * from the hair anchors, else a neutral default. All lengths are relative
 * to face height so the profile transfers to any head size.
 */
export function analyzeHairstyle(
  lm: FaceLandmarks,
  opts: { mask?: HairMaskAlpha | null; color?: string } = {},
): HairstyleProfile {
  const f = faceBox(lm);
  const color = opts.color ?? '#2b2118';
  let length = 0.05, widthRatio = 1.14, topRatio = 0.16, fringe = 0.25, parting = 0, sideLock = 0.4;
  let source: HairstyleProfile['source'] = '默认';

  const mask = opts.mask;
  if (mask && mask.width > 8 && mask.height > 8) {
    // Collect hair pixels in 0..1000 space. For a head+hair mask, hair is
    // what lies outside the face ellipse or above the hairline.
    const sx = 1000 / mask.width, sy = 1000 / mask.height;
    const rx = f.w * 0.54, ry = f.h * 0.58, cy = (f.top + f.chin) / 2;
    let n = 0;
    const xs: number[] = [], ys: number[] = [];
    const sideBottom = [0, 0]; // left / right outer-third lowest hair
    const fringeBottom = [0, 0, 0]; // left / centre / right forehead lowest hair
    let massX = 0;
    for (let y = 0; y < mask.height; y++) {
      for (let x = 0; x < mask.width; x++) {
        if (mask.alpha[y * mask.width + x] < 80) continue;
        const px = (x + 0.5) * sx, py = (y + 0.5) * sy;
        if (!mask.hairOnly) {
          const e = ((px - f.cx) / rx) ** 2 + ((py - cy) / ry) ** 2;
          if (e < 1 && py > f.top + f.h * 0.06) continue; // face interior
        }
        if (py > f.chin + f.h * 2.2 || Math.abs(px - f.cx) > f.w * 1.5) continue;
        n++; massX += px;
        xs.push(px); ys.push(py);
        const rel = (px - f.cx) / f.w;
        if (rel < -0.32) sideBottom[0] = Math.max(sideBottom[0], py);
        if (rel > 0.32) sideBottom[1] = Math.max(sideBottom[1], py);
        if (py < f.eyeY && py > f.top - f.h * 0.5) {
          const slot = rel < -0.16 ? 0 : rel > 0.16 ? 2 : 1;
          if (Math.abs(rel) < 0.55) fringeBottom[slot] = Math.max(fringeBottom[slot], py);
        }
      }
    }
    if (n > 40) {
      source = '分割蒙版';
      xs.sort((a, b) => a - b); ys.sort((a, b) => a - b);
      const pct = (arr: number[], q: number) => arr[Math.min(arr.length - 1, Math.floor(q * arr.length))];
      widthRatio = clamp((pct(xs, 0.995) - pct(xs, 0.005)) / f.w, 0.95, 1.9);
      topRatio = clamp((f.top - pct(ys, 0.005)) / f.h, 0.02, 0.55);
      const tip = Math.max(sideBottom[0], sideBottom[1]);
      if (tip > 0) length = clamp((tip - f.chin) / f.h, -0.35, 1.8);
      sideLock = clamp(((Math.min(sideBottom[0], sideBottom[1]) || tip) - f.eyeY) / (f.chin - f.eyeY), 0, 1.2);
      const fb = fringeBottom[1];
      fringe = fb > 0 ? clamp((fb - f.top) / Math.max(1, f.eyeY - f.top), 0, 1) : 0.08;
      // Parting: fringe hangs lower on the swept side; mass centroid as backup.
      const asym = (fringeBottom[2] - fringeBottom[0]) / f.h;
      parting = clamp(asym * 2.2 + ((massX / n - f.cx) / f.w) * 0.8, -1, 1);
      if (fringe < 0.2) parting = clamp(parting, -0.6, 0.6);
    }
  }

  // Fringe/parting cannot be read from a head+hair mask (bangs and forehead
  // are both filled); autofit already measured them into the bang anchors.
  if (lm.hairBangCenter) {
    fringe = clamp((lm.hairBangCenter.y - f.top) / Math.max(1, f.eyeY - f.top), 0, 1);
    if (source === '默认') source = '发型锚点';
  }
  if (lm.hairBangLeft && lm.hairBangRight) {
    parting = clamp(((lm.hairBangRight.y - lm.hairBangLeft.y) / f.h) * 2.2, -1, 1);
  }

  if (source !== '分割蒙版' && (lm.hairTop || lm.hairLeft || lm.hairTipLeft)) {
    source = '发型锚点';
    if (lm.hairTop) topRatio = clamp((f.top - lm.hairTop.y) / f.h, 0.02, 0.55);
    if (lm.hairLeft && lm.hairRight) widthRatio = clamp(Math.abs(lm.hairRight.x - lm.hairLeft.x) / f.w, 0.95, 1.9);
    const tip = Math.max(lm.hairTipLeft?.y ?? 0, lm.hairTipRight?.y ?? 0);
    if (tip > 0) {
      length = clamp((tip - f.chin) / f.h, -0.35, 1.8);
      sideLock = clamp((tip - f.eyeY) / Math.max(1, f.chin - f.eyeY), 0, 1.2);
    }
    if (lm.hairBangCenter) fringe = clamp((lm.hairBangCenter.y - f.top) / Math.max(1, f.eyeY - f.top), 0, 1);
    if (lm.hairBangLeft && lm.hairBangRight) {
      parting = clamp(((lm.hairBangRight.y - lm.hairBangLeft.y) / f.h) * 2.2, -1, 1);
    }
  }

  const volume = clamp((widthRatio - 1.18) / 0.95 + topRatio * 0.35, 0, 1);
  const partial = { length, volume, widthRatio, topRatio, fringe, parting, sideLock };
  return { ...partial, color, style: styleLabel(partial), source };
}

export interface HairBuildOptions {
  /** User 发量 multiplier (0.6..1.6). */
  volumeMul?: number;
  /** User 发长 multiplier on the below-chin length (0.4..1.8). */
  lengthMul?: number;
}

/**
 * Build the hair shell in world space around `box` (the same head box the
 * face mesh is shrink-wrapped to), facing +Z. Attach the returned group to
 * the head bone exactly like the face mesh.
 */
export function buildHairMesh(
  profile: HairstyleProfile,
  box: THREE.Box3,
  opts: HairBuildOptions = {},
): THREE.Group {
  const size = box.getSize(new THREE.Vector3());
  const mid = box.getCenter(new THREE.Vector3());
  const vol = clamp(profile.volume * (opts.volumeMul ?? 1), 0, 1.35);
  const lenMul = opts.lengthMul ?? 1;
  // Head ellipsoid the shell wraps. The face occupies the front of the box;
  // hair sits a shell-thickness proud of it.
  const rx = size.x * (0.56 + vol * 0.14);
  const rz = size.z * (0.56 + vol * 0.1);
  const cy = mid.y + size.y * 0.04;
  const ry = size.y * (0.52 + profile.topRatio * 0.18 + vol * 0.04);
  const chinY = mid.y - size.y * 0.34;
  const faceH = size.y * 0.82;

  // Hem depth (world Y) per azimuth. theta: 0 = front (+Z), ±PI = back.
  const hemY = (theta: number): number => {
    const front = Math.cos(theta); // 1 front, -1 back
    const side = Math.abs(Math.sin(theta));
    // Fringe line: bangs end between hairline and brows, swept by parting.
    const sweep = profile.parting * Math.sin(theta) * size.y * 0.1;
    const fringeY = cy + ry * (0.6 - profile.fringe * 0.34) + sweep;
    const sideY = chinY - Math.max(-0.3, profile.length * lenMul * 1.3) * faceH * (0.55 + profile.sideLock * 0.45);
    const backY = chinY - Math.max(-0.32, profile.length * lenMul * 1.3) * faceH;
    if (front > 0) {
      // Front quadrant: fringe in the middle, blending to side locks.
      const t = Math.pow(side, 4);
      return fringeY * (1 - t) + sideY * t;
    }
    const t = Math.pow(-front, 0.8);
    return sideY * (1 - t) + backY * t;
  };

  const SEG = 72, ROWS = 26;
  const pos: number[] = [], col: number[] = [], idx: number[] = [];
  const base = new THREE.Color(profile.color);
  const dark = base.clone().multiplyScalar(0.55);
  const light = base.clone().lerp(new THREE.Color('#ffffff'), 0.28);

  for (let j = 0; j <= ROWS; j++) {
    const v = j / ROWS; // 0 crown .. 1 hem
    for (let i = 0; i <= SEG; i++) {
      // Seam at the back: az starts at PI (z=-rz) and wraps through the
      // front (+Z at az=2PI). thetaF is azimuth from the front, -PI..PI.
      const az = Math.PI + (i / SEG) * Math.PI * 2;
      const sinT = Math.sin(az), cosT = Math.cos(az);
      const thetaF = ((az + Math.PI) % (Math.PI * 2)) - Math.PI;
      const hem = hemY(thetaF);
      // Polar angle from crown; hem below the equator extends downward.
      const phiHem = Math.acos(clamp((hem - cy) / ry, -1, 1));
      const phi = v * Math.min(phiHem, Math.PI * 0.72);
      const ring = Math.sin(phi);
      // Below-equator fall: straight drop with slight inward taper + wave.
      const drop = Math.max(0, (cy + ry * Math.cos(Math.PI * 0.72)) - hem) * Math.pow(v, 3);
      const taper = 1 - 0.16 * Math.pow(v, 4) * clamp(profile.length, 0, 1);
      const wave = Math.sin(az * 9 + v * 4) * size.x * 0.006 * v;
      const x = mid.x + sinT * rx * ring * taper + wave * cosT;
      const z = mid.z - size.z * 0.04 + cosT * rz * ring * taper - wave * sinT;
      let y = cy + ry * Math.cos(phi) - drop;
      if (j === ROWS) y += Math.sin(az * 14) * size.y * 0.012; // uneven tips
      pos.push(x, y, z);
      // Strand shading: fine azimuth stripes flowing crown->hem, darker
      // roots/tips, a soft highlight band offset toward the parting.
      const strand = 0.5 + 0.5 * Math.sin(az * 90 + Math.sin(v * 5 + az * 3) * 2.2);
      const highlight = Math.exp(-Math.pow((Math.sin(thetaF) - profile.parting * 0.55) * 2.4, 2))
        * Math.sin(Math.min(1, v * 1.15) * Math.PI) * 0.5;
      const shade = clamp(0.62 + strand * 0.52 + highlight - v * v * 0.14, 0, 1.3);
      const c = dark.clone().lerp(base, clamp(shade, 0, 1));
      if (shade > 1) c.lerp(light, (shade - 1) * 2.2);
      col.push(c.r, c.g, c.b);
    }
  }
  for (let j = 0; j < ROWS; j++) {
    for (let i = 0; i < SEG; i++) {
      const a = j * (SEG + 1) + i, b = a + 1, c = a + SEG + 1, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const shell = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.58, metalness: 0.04, side: THREE.DoubleSide,
  }));
  shell.renderOrder = 3;

  const group = new THREE.Group();
  group.name = 'reconstructedHair';
  group.add(shell);

  return group;
}
