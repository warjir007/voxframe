import * as THREE from 'three';
import type { BodyRigState, FaceLandmarks, Point2D } from '../core/types';

/**
 * Procedural test body generated from the photo's own proportions.
 *
 * Measurements come from the MediaPipe face mesh / head sphere (head size)
 * and the body-rig anchors (shoulders, torso, arms, legs) when they exist.
 * Anything the photo does not show (e.g. legs in a head-and-shoulders
 * portrait) falls back to standard anatomical ratios relative to head
 * height, and `estimated` says so — the result is a proportion-matched
 * mannequin for testing, not a reconstruction of the unseen body.
 */

export interface BodyProportions {
  /** All lengths in scene units; totalHeight is normalised to ~1.7. */
  totalHeight: number;
  headsTall: number;
  headW: number; headH: number; neck: number;
  neckTopR: number; neckBotR: number;
  shoulderW: number; hipW: number; torso: number;
  upperArm: number; forearm: number; hand: number;
  thigh: number; shin: number;
  armR: number; legR: number;
  /** True when body anchors were missing and ratios were estimated. */
  estimated: boolean;
  source: string;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const dist = (a: Point2D, b: Point2D) => Math.hypot(a.x - b.x, a.y - b.y);

/** Exact face, cranium, jaw, and neck measurements in 0..1000 portrait units. */
export function measureHeadAndNeckPx(
  lm: FaceLandmarks,
  rig?: BodyRigState | null,
): { faceW: number; faceH: number; headW: number; headH: number; jawW: number; neckH: number } {
  const v = lm.headSphere?.meshData?.verts;
  const a = rig?.detected ? rig.anchors : null;
  if (v && v.length >= 468 * 3) {
    const faceW = Math.abs(v[454 * 3] - v[234 * 3]);
    const faceH = Math.abs(v[152 * 3 + 1] - v[10 * 3 + 1]);
    const rawJawW = Math.abs(v[397 * 3] - v[172 * 3]);
    if (faceW > 20 && faceH > 20) {
      // `DEFAULT_FEATURE_FRACS` spans top(0.80) -> chin(0.05) = 0.75 of the 3D skull height,
      // and `landmarkFit` caps cheek half-width at 0.91 * skull half-width -> exact 1:1 X/Y match.
      const headH = faceH / 0.75;
      const headW = faceW / 0.90;
      const jawW = rawJawW > 12 ? rawJawW : faceW * 0.72;
      const chinY = v[152 * 3 + 1];
      const measuredNeck = a ? a.neck.y - chinY : 0;
      const neckH = measuredNeck > faceH * 0.16
        ? clamp(measuredNeck, headH * 0.24, headH * 0.50)
        : headH * 0.34;
      return { faceW, faceH, headW, headH, jawW, neckH };
    }
  }
  if (lm.headSphere) {
    const headW = lm.headSphere.rx * 2;
    const headH = lm.headSphere.ry * 2;
    const faceW = headW * 0.90;
    const faceH = headH * 0.75;
    const chinY = lm.chinBottom?.y ?? (lm.headSphere.cy + lm.headSphere.ry * 0.9);
    const measuredNeck = a ? a.neck.y - chinY : 0;
    const neckH = measuredNeck > faceH * 0.16
      ? clamp(measuredNeck, headH * 0.24, headH * 0.50)
      : headH * 0.34;
    return { faceW, faceH, headW, headH, jawW: faceW * 0.72, neckH };
  }
  const eyeD = dist(lm.leftEye, lm.rightEye) || 90;
  const faceW = eyeD * 2.3;
  const faceH = eyeD * 2.4;
  const headH = faceH / 0.75;
  const headW = faceW / 0.90;
  return { faceW, faceH, headW, headH, jawW: faceW * 0.72, neckH: headH * 0.34 };
}

/** Head width/height in 0..1000 portrait units, from mesh, sphere, or eyes. */
export function headSizePx(lm: FaceLandmarks): { w: number; h: number } {
  const m = measureHeadAndNeckPx(lm);
  return { w: m.faceW, h: m.headH };
}

export function deriveProportions(lm: FaceLandmarks, rig?: BodyRigState | null): BodyProportions {
  const head = measureHeadAndNeckPx(lm, rig);
  const H = head.headH; // one exact anatomical head-height unit, in portrait px
  const a = rig?.detected ? rig.anchors : null;
  // Standard ratios (in head heights) used wherever the photo is silent.
  const r = {
    neck: clamp(head.neckH / H, 0.24, 0.50),
    shoulderW: 1.9, hipW: 1.25, torso: 2.3,
    upperArm: 1.35, forearm: 1.15, hand: 0.75, thigh: 1.85, shin: 1.75,
    armR: 0.16, legR: 0.24,
  };
  let measured = 0;
  if (a) {
    const sh = dist(a.leftArm.shoulder, a.rightArm.shoulder) / H;
    if (sh > 0.5) { r.shoulderW = clamp(sh, 1.3, 2.7); measured++; }
    const torso = dist(a.neck, a.pelvis) / H;
    if (torso > 0.8) { r.torso = clamp(torso, 1.6, 3.3); measured++; }
    const arm = (s: typeof a.leftArm) => ({
      up: dist(s.shoulder, s.elbow) / H, fo: dist(s.elbow, s.wrist) / H,
      w: (s.upperArmWidth ?? 0) / H,
    });
    const arms = [arm(a.leftArm), arm(a.rightArm)].filter((x) => x.up > 0.4);
    if (arms.length) {
      r.upperArm = clamp(arms.reduce((s, x) => s + x.up, 0) / arms.length, 0.9, 1.8);
      r.forearm = clamp(arms.reduce((s, x) => s + x.fo, 0) / arms.length, 0.8, 1.7);
      const w = arms.map((x) => x.w).filter((x) => x > 0.03);
      if (w.length) r.armR = clamp(w.reduce((s, x) => s + x, 0) / w.length, 0.1, 0.34);
      measured++;
    }
    const legs = [a.leftLeg, a.rightLeg].filter(Boolean) as NonNullable<typeof a.leftLeg>[];
    if (legs.length) {
      const th = legs.map((l) => dist(l.hip, l.knee) / H).filter((x) => x > 0.5);
      const sn = legs.map((l) => dist(l.knee, l.ankle) / H).filter((x) => x > 0.5);
      if (th.length) { r.thigh = clamp(th.reduce((s, x) => s + x, 0) / th.length, 1.2, 2.5); measured++; }
      if (sn.length) { r.shin = clamp(sn.reduce((s, x) => s + x, 0) / sn.length, 1.1, 2.4); measured++; }
      if (a.leftLeg && a.rightLeg) {
        const hip = dist(a.leftLeg.hip, a.rightLeg.hip) / H;
        if (hip > 0.3) r.hipW = clamp(hip * 1.5, 0.85, 1.9); // hip joints -> outer hip width
      }
      const tw = legs.map((l) => (l.thighWidth ?? 0) / H).filter((x) => x > 0.03);
      if (tw.length) r.legR = clamp(tw.reduce((s, x) => s + x, 0) / tw.length, 0.14, 0.4);
    }
  }
  const ankle = 0.28;
  const headsTall = 1 + r.neck + r.torso + r.thigh + r.shin + ankle;
  const u = 1.7 / headsTall; // scene units per head height
  const headW = clamp(head.headW / H, 0.58, 0.96) * u;
  const jawRatio = clamp(head.jawW / Math.max(1, head.headW), 0.55, 0.85);
  // Match neck radius directly to the portrait's jawline width (never too skinny/thick).
  const neckTopR = clamp(headW * jawRatio * 0.38, headW * 0.23, headW * 0.34);
  const neckBotR = clamp(neckTopR * 1.16, neckTopR * 1.08, headW * 0.39);
  return {
    totalHeight: 1.7, headsTall,
    headW, headH: u, neck: r.neck * u,
    neckTopR, neckBotR,
    shoulderW: r.shoulderW * u, hipW: r.hipW * u, torso: r.torso * u,
    upperArm: r.upperArm * u, forearm: r.forearm * u, hand: r.hand * u,
    thigh: r.thigh * u, shin: r.shin * u, armR: r.armR * u, legR: r.legR * u,
    estimated: measured < 3,
    source: measured >= 3 ? '照片骨骼锚点' : measured > 0 ? '照片锚点+标准比例补全' : '头部尺寸+标准比例',
  };
}

export interface PhotoColors { skin: string; hair: string; top: string; pants: string; shoes: string }
export const DEFAULT_COLORS: PhotoColors = {
  skin: '#e8b48f', hair: '#2b2118', top: '#3b6ea5', pants: '#334155', shoes: '#1f2937',
};

/** Average colour of a patch around a 0..1000 point; null when unusable. */
export function samplePatch(
  data: Uint8ClampedArray, w: number, h: number, p: Point2D, radius = 6,
): string | null {
  const cx = Math.round((p.x / 1000) * w), cy = Math.round((p.y / 1000) * h);
  let r = 0, g = 0, b = 0, n = 0;
  for (let y = Math.max(0, cy - radius); y < Math.min(h, cy + radius); y++) {
    for (let x = Math.max(0, cx - radius); x < Math.min(w, cx + radius); x++) {
      const i = (y * w + x) * 4;
      r += data[i]; g += data[i + 1]; b += data[i + 2]; n++;
    }
  }
  if (!n) return null;
  const hex = (v: number) => Math.round(v / n).toString(16).padStart(2, '0');
  return `#${hex(r)}${hex(g)}${hex(b)}`;
}

const darken = (hex: string, k: number) => {
  const n = parseInt(hex.slice(1), 16);
  const c = (v: number) => Math.round(v * k).toString(16).padStart(2, '0');
  return `#${c((n >> 16) & 255)}${c((n >> 8) & 255)}${c(n & 255)}`;
};

/** Sample skin / hair / clothing colours from the portrait buffer. */
export function samplePhotoColors(
  canvas: HTMLCanvasElement, lm: FaceLandmarks, rig?: BodyRigState | null,
): PhotoColors {
  try {
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const W = canvas.width, H = canvas.height;
    const mid = (a: Point2D, b: Point2D) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
    const faceC = mid(lm.leftEye, lm.rightEye);
    const cheek = mid(faceC, mid(lm.mouthLeft, lm.mouthRight));
    const head = headSizePx(lm);
    const a = rig?.detected ? rig.anchors : null;
    const skin = samplePatch(data, W, H, { x: cheek.x - head.w * 0.22, y: cheek.y })
      ?? samplePatch(data, W, H, cheek);
    // Hair colour must come from above the hairline (faceTop itself is
    // forehead skin) or from the side hair anchors.
    const hairPt = lm.hairTop && lm.faceTop
      ? { x: (lm.hairTop.x + lm.faceTop.x) / 2, y: (lm.hairTop.y + lm.faceTop.y) / 2 }
      : lm.hairLeft ?? { x: faceC.x, y: (lm.faceTop?.y ?? faceC.y - head.h * 0.52) - head.h * 0.16 };
    const hair = samplePatch(data, W, H, hairPt)
      ?? (lm.hairRight ? samplePatch(data, W, H, lm.hairRight) : null);
    const top = samplePatch(data, W, H, a?.chestCenter ?? { x: faceC.x, y: faceC.y + head.h * 1.15 });
    const pants = a ? samplePatch(data, W, H, { x: a.pelvis.x, y: a.pelvis.y + head.h * 0.5 }) : null;
    // Reject grey/blue "skin" (background or cartoon shading sampled by mistake).
    const skinOk = skin && (() => {
      const n = parseInt(skin.slice(1), 16);
      const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
      return r >= g && g >= b - 12 && r - b > 18;
    })();
    return {
      skin: skinOk ? skin : DEFAULT_COLORS.skin,
      hair: hair ?? DEFAULT_COLORS.hair,
      top: top ?? DEFAULT_COLORS.top,
      pants: pants ?? (top ? darken(top, 0.55) : DEFAULT_COLORS.pants),
      shoes: DEFAULT_COLORS.shoes,
    };
  } catch {
    return DEFAULT_COLORS; // tainted canvas etc. — palette fallback
  }
}

export interface GeneratedBody {
  group: THREE.Group;
  bones: Map<string, THREE.Bone>;
  head: THREE.Bone;
  headBox: THREE.Box3;
  height: number;
}

const mat = (color: string) => new THREE.MeshStandardMaterial({ color, roughness: 0.82, metalness: 0.02 });

function bone(name: string, parent: THREE.Object3D, x = 0, y = 0, z = 0): THREE.Bone {
  const b = new THREE.Bone();
  b.name = name;
  b.position.set(x, y, z);
  parent.add(b);
  return b;
}

/** Capsule limb hanging down -Y from its joint bone. */
function limb(parent: THREE.Object3D, len: number, r: number, color: string, taper = 0.82) {
  const geo = new THREE.CapsuleGeometry(r, Math.max(0.01, len - r * 1.1), 6, 18);
  const m = new THREE.Mesh(geo, mat(color));
  m.position.y = -len / 2;
  m.scale.set(1, 1, 0.92);
  parent.add(m);
  const tip = new THREE.Mesh(new THREE.SphereGeometry(r * taper, 16, 12), mat(color));
  tip.position.y = -len;
  parent.add(tip);
  return m;
}

/**
 * Build an anatomically sculpted multi-ring neck BufferGeometry in `Neck` bone space:
 *  - Bottom (`t = 0`) flares naturally into the trapezius shoulder slope & sinks into `chestCap`.
 *  - Mid-shaft follows an elliptical cervical profile with subtle laryngeal/nuchal contour
 *    and tucks gently rearward behind the chin prominence (`zOff < 0` near top).
 *  - Top (`t = 1`) extends cleanly inside `head-skull` with occipital rise so front, side,
 *    and rear views have zero air gap at any head turn/nod angle.
 */
export const DEFAULT_NECK_FRONT_FLAT_RATIO = 0.33;

/**
 * Cross-section front Z fraction (0 at side edge sinT=0, 1.0 flat plateau for sinT >= edgeSin):
 *  - `flatRatio = 0` yields a pure rounded semicircle (`sinT`).
 *  - `flatRatio = 0.33` (default) yields a genuinely flat front one-third chord (|x| <= ~0.69r) with C¹ rounded sides.
 *  - Larger values smoothly widen the flat front plane up to 80% while keeping C¹ rounded sides.
 */
export function evalFlatNeckFrontFraction(
  sinT: number,
  flatRatio = DEFAULT_NECK_FRONT_FLAT_RATIO,
): number {
  if (sinT <= 0) return 0;
  const r = clamp(Number.isFinite(flatRatio) ? flatRatio : DEFAULT_NECK_FRONT_FLAT_RATIO, 0, 0.80);
  if (r <= 1e-4) return sinT;
  const edgeSin = clamp(1.0 - r * 0.8485, 0.20, 0.995);
  const flatCurve = sinT >= edgeSin ? 1.0 : (() => {
    const u = sinT / edgeSin;
    return u * (2 - u);
  })();
  const blend = clamp(r / 0.10, 0, 1);
  return sinT * (1 - blend) + flatCurve * blend;
}

const smoothStep = (a: number, b: number, v: number) => {
  const k = clamp((v - a) / Math.max(1e-6, b - a), 0, 1);
  return k * k * (3 - 2 * k);
};

export function computeNeckProfileZ(
  t: number,
  r: number,
  sinT: number,
  headW: number,
  adamsScale: number,
  flatRatio = DEFAULT_NECK_FRONT_FLAT_RATIO,
): number {
  if (sinT <= 0) return sinT * r;
  const flatFrac = evalFlatNeckFrontFraction(sinT, flatRatio);
  const chinTuck = 1.0 - 0.26 * smoothStep(0.74, 0.96, t) * flatFrac;
  const adams =
    Math.exp(-Math.pow((t - 0.54) / 0.12, 2)) *
    Math.pow(sinT, 3.2) *
    0.022 *
    headW;
  return 0.44 * r * flatFrac * chinTuck + adamsScale * adams;
}

/**
 * Build a solid cylinder neck BufferGeometry in `Neck` bone space:
 *  - Back half (`z <= 0`) keeps full circular cylindrical roundness.
 *  - Front portion (`flatRatio`, default 0.33 = front 1/3) is a flat vertical plane
 *    with C¹ rounded lateral sides, plus subtle localized Adam's apple bump and upper chin tuck.
 */
export function buildSculptedNeckGeometry(
  p: BodyProportions,
  opts: { adamsApple?: number; neckFrontFlatRatio?: number } = {},
): THREE.BufferGeometry {
  const heightSegs = 20;
  const radialSegs = 36;
  const cols = radialSegs + 1;
  const sideVertsCount = (heightSegs + 1) * cols;
  const bottomCapVertsCount = radialSegs + 2;
  const topCapVertsCount = radialSegs + 2;
  const totalVerts = sideVertsCount + bottomCapVertsCount + topCapVertsCount;

  const pos = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  const neckT = new Float32Array(totalVerts);
  const unitBump = new Float32Array(totalVerts);
  const adamsAttr = new Float32Array(totalVerts * 3);

  const yBot = -p.headH * 0.18;
  const yTop = p.neck + p.headH * 0.20;
  const neckH = yTop - yBot;
  const adamsScale = clamp(opts.adamsApple ?? 1.0, 0, 2.5);
  const flatRatio = clamp(opts.neckFrontFlatRatio ?? DEFAULT_NECK_FRONT_FLAT_RATIO, 0, 0.80);

  const adamsUnit = (t: number, sinT: number) => {
    if (sinT <= 0) return 0;
    return Math.exp(-Math.pow((t - 0.54) / 0.12, 2)) * Math.pow(sinT, 3.2) * 0.022 * p.headW;
  };

  const neckProfileZ = (t: number, r: number, sinT: number) =>
    computeNeckProfileZ(t, r, sinT, p.headW, adamsScale, flatRatio);

  let vIdx = 0;

  // 1. Side walls of the solid neck cylinder
  for (let iy = 0; iy <= heightSegs; iy++) {
    const t = iy / heightSegs;
    const y = yBot + neckH * t;
    const r = p.neckBotR * (1 - t) + p.neckTopR * t;

    for (let ix = 0; ix <= radialSegs; ix++) {
      const u = ix / radialSegs;
      const theta = u * Math.PI * 2;
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);

      pos[vIdx * 3] = cosT * r;
      pos[vIdx * 3 + 1] = y;
      pos[vIdx * 3 + 2] = neckProfileZ(t, r, sinT);

      uvs[vIdx * 2] = u;
      uvs[vIdx * 2 + 1] = t;
      neckT[vIdx] = t;
      unitBump[vIdx] = adamsUnit(t, sinT);
      vIdx++;
    }
  }

  for (let iy = 0; iy <= heightSegs; iy++) {
    const iyD = Math.max(0, iy - 1);
    const iyU = Math.min(heightSegs, iy + 1);
    for (let ix = 0; ix <= radialSegs; ix++) {
      const idx = iy * cols + ix;
      const ixL = (ix - 1 + radialSegs) % radialSegs;
      const ixR = (ix + 1) % radialSegs;
      const iL = iy * cols + ixL;
      const iR = iy * cols + ixR;
      const iD = iyD * cols + ix;
      const iU = iyU * cols + ix;
      const dx = pos[iR * 3] - pos[iL * 3];
      const dy = pos[iU * 3 + 1] - pos[iD * 3 + 1];
      const dbdx = Math.abs(dx) > 1e-6 ? (unitBump[iR] - unitBump[iL]) / dx : 0;
      const dbdy = Math.abs(dy) > 1e-6 ? (unitBump[iU] - unitBump[iD]) / dy : 0;
      adamsAttr[idx * 3] = unitBump[idx];
      adamsAttr[idx * 3 + 1] = dbdx;
      adamsAttr[idx * 3 + 2] = dbdy;
    }
  }

  // 2. Bottom cap (outward normal -Y)
  const bottomCenterIdx = vIdx;
  pos[vIdx * 3] = 0;
  pos[vIdx * 3 + 1] = yBot;
  pos[vIdx * 3 + 2] = -p.neckBotR * 0.22;
  uvs[vIdx * 2] = 0.5;
  uvs[vIdx * 2 + 1] = 0.39;
  neckT[vIdx] = 0;
  vIdx++;

  const bottomRimStart = vIdx;
  for (let ix = 0; ix <= radialSegs; ix++) {
    const u = ix / radialSegs;
    const theta = u * Math.PI * 2;
    const cosT = Math.cos(theta);
    const sinT = Math.sin(theta);
    const r = p.neckBotR;
    pos[vIdx * 3] = cosT * r;
    pos[vIdx * 3 + 1] = yBot;
    pos[vIdx * 3 + 2] = neckProfileZ(0, r, sinT);
    uvs[vIdx * 2] = 0.5 + 0.5 * cosT;
    uvs[vIdx * 2 + 1] = 0.5 + 0.5 * sinT;
    neckT[vIdx] = 0;
    vIdx++;
  }

  // 3. Top cap (outward normal +Y), centered cleanly inside the rim
  const topCenterIdx = vIdx;
  pos[vIdx * 3] = 0;
  pos[vIdx * 3 + 1] = yTop;
  pos[vIdx * 3 + 2] = -p.neckTopR * 0.32;
  uvs[vIdx * 2] = 0.5;
  uvs[vIdx * 2 + 1] = 0.34;
  neckT[vIdx] = 1;
  vIdx++;

  const topRimStart = vIdx;
  for (let ix = 0; ix <= radialSegs; ix++) {
    const u = ix / radialSegs;
    const theta = u * Math.PI * 2;
    const cosT = Math.cos(theta);
    const sinT = Math.sin(theta);
    const r = p.neckTopR;
    pos[vIdx * 3] = cosT * r;
    pos[vIdx * 3 + 1] = yTop;
    pos[vIdx * 3 + 2] = neckProfileZ(1, r, sinT);
    uvs[vIdx * 2] = 0.5 + 0.5 * cosT;
    uvs[vIdx * 2 + 1] = 0.5 + 0.5 * sinT;
    neckT[vIdx] = 1;
    vIdx++;
  }

  const indices: number[] = [];

  // Outward CCW winding on cylinder wall: (a, c, b), (b, c, d) -> +Z normal on front
  for (let iy = 0; iy < heightSegs; iy++) {
    for (let ix = 0; ix < radialSegs; ix++) {
      const a = iy * cols + ix;
      const b = a + 1;
      const c = a + cols;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  // Bottom cap outward (-Y): (center, r0, r1)
  for (let ix = 0; ix < radialSegs; ix++) {
    const r0 = bottomRimStart + ix;
    const r1 = bottomRimStart + ix + 1;
    indices.push(bottomCenterIdx, r0, r1);
  }

  // Top cap outward (+Y): (center, r1, r0)
  for (let ix = 0; ix < radialSegs; ix++) {
    const r0 = topRimStart + ix;
    const r1 = topRimStart + ix + 1;
    indices.push(topCenterIdx, r1, r0);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute('aNeckT', new THREE.BufferAttribute(neckT, 1));
  geo.setAttribute('aAdamsApple', new THREE.BufferAttribute(adamsAttr, 3));
  geo.setIndex(indices);
  geo.userData.neckGrid = { heightSegs, radialSegs };
  geo.userData.neckShape = {
    yBot,
    neckH,
    neckBotR: p.neckBotR,
    neckTopR: p.neckTopR,
    headW: p.headW,
    adamsScale,
    heightSegs,
    radialSegs,
  };
  geo.computeVertexNormals();

  const norm = geo.attributes.normal as THREE.BufferAttribute;
  for (let iy = 0; iy <= heightSegs; iy++) {
    const i0 = iy * cols;
    const i1 = i0 + radialSegs;
    const nx = norm.getX(i0) + norm.getX(i1);
    const ny = norm.getY(i0) + norm.getY(i1);
    const nz = norm.getZ(i0) + norm.getZ(i1);
    const len = Math.hypot(nx, ny, nz) || 1;
    norm.setXYZ(i0, nx / len, ny / len, nz / len);
    norm.setXYZ(i1, nx / len, ny / len, nz / len);
  }
  norm.needsUpdate = true;
  return geo;
}

/**
 * Update an existing sculpted neck geometry (standalone preview without `projectFace`)
 * when the user adjusts the front flat ratio slider.
 */
export function updateSculptedNeckFlatRatio(
  geo: THREE.BufferGeometry,
  flatRatio: number,
): boolean {
  const shape = geo.userData?.neckShape as
    | {
        neckBotR: number;
        neckTopR: number;
        headW: number;
        adamsScale: number;
        heightSegs: number;
        radialSegs: number;
      }
    | undefined;
  if (!shape) return false;
  const posAttr = geo.attributes.position as THREE.BufferAttribute | undefined;
  if (!posAttr) return false;

  const { neckBotR, neckTopR, headW, adamsScale, heightSegs, radialSegs } = shape;
  const cols = radialSegs + 1;
  const clampedFlat = clamp(Number.isFinite(flatRatio) ? flatRatio : DEFAULT_NECK_FRONT_FLAT_RATIO, 0, 0.80);

  let vIdx = 0;
  for (let iy = 0; iy <= heightSegs; iy++) {
    const t = iy / heightSegs;
    const r = neckBotR * (1 - t) + neckTopR * t;
    for (let ix = 0; ix <= radialSegs; ix++) {
      const sinT = Math.sin((ix / radialSegs) * Math.PI * 2);
      posAttr.setZ(vIdx, computeNeckProfileZ(t, r, sinT, headW, adamsScale, clampedFlat));
      vIdx++;
    }
  }
  // Bottom cap center (1) + rim
  vIdx++;
  for (let ix = 0; ix <= radialSegs; ix++) {
    const sinT = Math.sin((ix / radialSegs) * Math.PI * 2);
    posAttr.setZ(vIdx, computeNeckProfileZ(0, neckBotR, sinT, headW, adamsScale, clampedFlat));
    vIdx++;
  }
  // Top cap center (1) + rim
  vIdx++;
  for (let ix = 0; ix <= radialSegs; ix++) {
    const sinT = Math.sin((ix / radialSegs) * Math.PI * 2);
    posAttr.setZ(vIdx, computeNeckProfileZ(1, neckTopR, sinT, headW, adamsScale, clampedFlat));
    vIdx++;
  }

  posAttr.needsUpdate = true;
  geo.computeVertexNormals();
  const norm = geo.attributes.normal as THREE.BufferAttribute;
  for (let iy = 0; iy <= heightSegs; iy++) {
    const i0 = iy * cols;
    const i1 = i0 + radialSegs;
    const nx = norm.getX(i0) + norm.getX(i1);
    const ny = norm.getY(i0) + norm.getY(i1);
    const nz = norm.getZ(i0) + norm.getZ(i1);
    const len = Math.hypot(nx, ny, nz) || 1;
    norm.setXYZ(i0, nx / len, ny / len, nz / len);
    norm.setXYZ(i1, nx / len, ny / len, nz / len);
  }
  norm.needsUpdate = true;
  return true;
}

/**
 * Build the procedural `head-skull` BufferGeometry:
 *  - Back half (`z <= 0`) keeps full spherical cranial roundness.
 *  - Front half (`z > 0`) is smoothly flattened (not a protruding semicircle)
 *    with C¹ tangent continuity at the ear/temple plane (`z = 0`).
 */
export function buildProceduralHeadGeometry(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(0.5, 48, 36);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const ss = (a: number, b: number, v: number) => {
    const k = clamp((v - a) / Math.max(1e-6, b - a), 0, 1);
    return k * k * (3 - 2 * k);
  };
  for (let i = 0; i < pos.count; i++) {
    const z = pos.getZ(i);
    if (z > 0) {
      const fz = clamp(z / 0.5, 0, 1);
      const flatten = 1.0 - 0.42 * ss(0.0, 0.38, fz) - 0.08 * fz * fz;
      pos.setZ(i, z * flatten);
    }
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

/** Build the proportion-matched humanoid. Feet rest on y=0, facing +Z. */
export function buildProceduralBody(
  p: BodyProportions,
  c: PhotoColors,
  opts: { hairCap?: boolean; adamsApple?: number; neckFrontFlatRatio?: number } = {},
): GeneratedBody {
  const group = new THREE.Group();
  const bones = new Map<string, THREE.Bone>();
  const reg = (b: THREE.Bone) => { bones.set(b.name, b); return b; };

  const hipY = p.shin + p.thigh + 0.28 * p.headH;
  const hips = reg(bone('Hips', group, 0, hipY, 0));
  // Pelvis / shorts block.
  const pelvis = new THREE.Mesh(
    new THREE.CylinderGeometry(p.hipW * 0.52, p.hipW * 0.46, p.headH * 0.62, 24), mat(c.pants));
  pelvis.scale.z = 0.66;
  pelvis.position.y = -p.headH * 0.1;
  hips.add(pelvis);

  const spine = reg(bone('Spine', hips, 0, p.headH * 0.22, 0));
  const chest = reg(bone('Chest', spine, 0, p.torso * 0.52, 0));
  // Torso: tapered, elliptical cross-section, clothing colour.
  const torso = new THREE.Mesh(
    new THREE.CylinderGeometry(p.shoulderW * 0.45, Math.max(p.hipW * 0.52, p.shoulderW * 0.35), p.torso, 28), mat(c.top));
  torso.scale.z = 0.58;
  torso.position.y = p.torso * 0.34;
  spine.add(torso);
  const chestCap = new THREE.Mesh(new THREE.SphereGeometry(p.shoulderW * 0.45, 28, 18), mat(c.top));
  // Keep the collar above the neck's bottom even on tall, narrow torsos.
  const capHeight = Math.max(p.shoulderW * 0.45 * 0.42, p.torso * 0.16);
  chestCap.scale.set(1, capHeight / (p.shoulderW * 0.45), 0.58);
  chestCap.position.y = p.torso * 0.32;
  chest.add(chestCap);

  const neck = reg(bone('Neck', chest, 0, p.torso * 0.48, 0));
  const neckMesh = new THREE.SkinnedMesh(
    buildSculptedNeckGeometry(p, {
      adamsApple: opts.adamsApple,
      neckFrontFlatRatio: opts.neckFrontFlatRatio,
    }),
    mat(c.skin),
  );
  neckMesh.name = 'neck';
  neck.add(neckMesh);

  const head = reg(bone('Head', neck, 0, p.neck + p.headH * 0.16, 0));
  // Weight both caps and the shaft by height, independent of live profile edits.
  const heights = neckMesh.geometry.getAttribute('aNeckT');
  const indices = new Uint16Array(heights.count * 4);
  const weights = new Float32Array(heights.count * 4);
  for (let i = 0; i < heights.count; i++) {
    const t = heights.getX(i);
    const lower = 1 - smooth((t - 0.15) / 0.4);
    const upper = smooth((t - 0.55) / 0.45);
    indices[i * 4 + 1] = 1;
    indices[i * 4 + 2] = 2;
    weights[i * 4] = lower;
    weights[i * 4 + 1] = 1 - lower - upper;
    weights[i * 4 + 2] = upper;
  }
  neckMesh.geometry.setAttribute('skinIndex', new THREE.BufferAttribute(indices, 4));
  neckMesh.geometry.setAttribute('skinWeight', new THREE.BufferAttribute(weights, 4));
  const skull = new THREE.Mesh(buildProceduralHeadGeometry(), mat(c.skin));
  skull.name = 'head-skull';
  skull.scale.set(p.headW, p.headH, p.headW * 1.04);
  skull.position.y = p.headH * 0.34;
  head.add(skull);
  // Hair cap: slightly larger partial sphere swept back.
  const hair = new THREE.Mesh(
    new THREE.SphereGeometry(0.53, 40, 26, 0, Math.PI * 2, 0, Math.PI * 0.62), mat(c.hair));
  hair.name = 'hair-cap';
  hair.userData.generatedHair = true;
  hair.scale.copy(skull.scale);
  hair.position.set(0, p.headH * 0.35, -p.headW * 0.045);
  hair.rotation.x = -0.22;
  // The reconstructed hairstyle shell replaces this generic cap when on.
  if (opts.hairCap !== false) head.add(hair);

  for (const side of ['Left', 'Right'] as const) {
    const s = side === 'Left' ? -1 : 1;
    const shoulder = reg(bone(`${side}Shoulder`, chest, s * p.shoulderW * 0.5, p.torso * 0.42, 0));
    shoulder.rotation.z = s * 0.13; // arms hang slightly out
    const shoulderBall = new THREE.Mesh(new THREE.SphereGeometry(p.armR * 1.18, 20, 14), mat(c.top));
    shoulder.add(shoulderBall); // keeps the joint covered while waving
    limb(shoulder, p.upperArm, p.armR, c.top); // sleeve
    const elbow = reg(bone(`${side}Elbow`, shoulder, 0, -p.upperArm, 0));
    elbow.rotation.x = -0.08;
    limb(elbow, p.forearm, p.armR * 0.82, c.skin);
    const wrist = reg(bone(`${side}Wrist`, elbow, 0, -p.forearm, 0));
    const hand = new THREE.Mesh(new THREE.CapsuleGeometry(p.armR * 0.78, p.hand * 0.55, 6, 14), mat(c.skin));
    hand.scale.z = 0.55;
    hand.position.y = -p.hand * 0.45;
    wrist.add(hand);

    const hip = reg(bone(`${side}Hip`, hips, s * p.hipW * 0.27, -p.headH * 0.18, 0));
    limb(hip, p.thigh, p.legR, c.pants, 0.78);
    const knee = reg(bone(`${side}Knee`, hip, 0, -p.thigh, 0));
    limb(knee, p.shin, p.legR * 0.72, c.pants, 0.66);
    const ankle = reg(bone(`${side}Ankle`, knee, 0, -p.shin, 0));
    const foot = new THREE.Mesh(new THREE.BoxGeometry(p.legR * 1.15, p.headH * 0.16, p.headH * 0.62), mat(c.shoes));
    foot.position.set(0, -p.headH * 0.2, p.headH * 0.16);
    ankle.add(foot);
  }

  // Ground disc so orbit/scale reads clearly.
  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(0.85, 40),
    new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 1 }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.001;
  group.add(ground);

  group.updateMatrixWorld(true);
  neckMesh.bind(new THREE.Skeleton([chest, neck, head]));
  const headWorld = new THREE.Vector3();
  head.getWorldPosition(headWorld);
  const box = new THREE.Box3(
    new THREE.Vector3(-p.headW * 0.62, headWorld.y - p.headH * 0.28, -p.headW * 0.62),
    new THREE.Vector3(p.headW * 0.62, headWorld.y + p.headH * 0.92, p.headW * 0.62),
  );
  return { group, bones, head, headBox: box, height: p.totalHeight };
}

export type TestAnim = 'idle' | 'wave' | 'nod';
export const ANIM_SECONDS: Record<TestAnim, number> = { idle: Infinity, wave: 3.2, nod: 2.4 };

const smooth = (x: number) => { const t = clamp(x, 0, 1); return t * t * (3 - 2 * t); };

/**
 * Pose the generated body for one frame. `rest` holds each bone's rest
 * euler; idle sway always runs underneath, wave/nod blend over it.
 */
export function poseGenerated(
  bones: Map<string, THREE.Bone>,
  rest: Map<string, THREE.Euler>,
  time: number,
  anim: TestAnim,
  animElapsed: number,
  pose?: { pitch: number; yaw: number; roll: number } | null,
) {
  const set = (name: string, x = 0, y = 0, z = 0) => {
    const b = bones.get(name), r = rest.get(name);
    if (b && r) b.rotation.set(r.x + x, r.y + y, r.z + z);
  };
  const breath = Math.sin(time * 1.6);
  const idleHeadX = Math.sin(time * 0.9) * 0.03;
  const idleHeadY = Math.sin(time * 0.5) * 0.09;
  const idleHeadZ = Math.sin(time * 0.6) * 0.02;
  set('Spine', breath * 0.012, 0, Math.sin(time * 0.7) * 0.02);
  set('Chest', breath * 0.014, Math.sin(time * 0.45) * 0.03, 0);
  set('Neck', idleHeadX, idleHeadY, idleHeadZ);
  let x = idleHeadX, y = idleHeadY, z = idleHeadZ;
  set('LeftShoulder', Math.sin(time * 1.6) * 0.03, 0, -breath * 0.02);
  set('RightShoulder', -Math.sin(time * 1.6) * 0.03, 0, breath * 0.02);
  set('LeftElbow', -0.05 + Math.sin(time * 1.1) * 0.04);
  set('RightElbow', -0.05 - Math.sin(time * 1.1) * 0.04);
  set('Hips', 0, Math.sin(time * 0.45) * 0.02, Math.sin(time * 0.7) * 0.012);

  if (anim === 'wave') {
    const env = smooth(animElapsed / 0.45) * (1 - smooth((animElapsed - 2.6) / 0.5));
    // Raise the right arm up-out, then oscillate the forearm.
    set('RightShoulder', -0.15 * env, 0, 2.55 * env + breath * 0.02);
    set('RightElbow', -0.1 * env, 0, Math.sin(animElapsed * Math.PI * 4.4) * 0.55 * env);
    set('Neck', 0, -0.18 * env, 0.08 * env);
    x = 0; y = -0.18 * env; z = 0.08 * env;
  } else if (anim === 'nod') {
    const env = smooth(animElapsed / 0.3) * (1 - smooth((animElapsed - 1.9) / 0.45));
    const nodX = Math.abs(Math.sin(animElapsed * Math.PI * 1.7)) * 0.38 * env;
    set('Neck', nodX, 0, 0);
    x = nodX; y = 0; z = 0;
    set('Chest', 0.1 * env, 0, 0);
  }

  // Always rebuild from rest. Null keeps the anchor plane's original animation pivot.
  set('Neck', x, y, z);
  set('Head');
  if (pose === null) return;
  const neck = bones.get('Neck'), head = bones.get('Head');
  const target = neck ?? head;
  if (pose && target) {
    target.rotation.x += pose.pitch;
    target.rotation.y += pose.yaw;
    target.rotation.z += pose.roll;
  }
  if (!neck || !head) return;
  // Split the original combined XYZ turn, not each Euler axis independently.
  const neckRest = rest.get('Neck');
  if (!neckRest) return;
  const scratch = new THREE.Quaternion().setFromEuler(neckRest);
  head.quaternion.premultiply(neck.quaternion);
  neck.quaternion.slerp(scratch, 0.6); // retain 40% at the neck
  head.quaternion.premultiply(scratch.copy(neck.quaternion).invert());
}
