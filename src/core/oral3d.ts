// Parametric 3D teeth, gums and oral-cavity interior (pure geometry, no WebGL).
//
// Coordinate frame matches tongue3d: x right, y up, z toward the viewer.
// Teeth use adult crown sizes (mm) laid edge to edge along a horseshoe arch.
// Gums follow every tooth neck; palate, floor and cheeks are welded to the gum
// edges so there are no gaps. The mandible (lower teeth, gum, floor) rotates
// about a condyle hinge behind the arch.

export interface Oral3DConfig {
  /** Whole mouth in 3D: tongue + teeth + gums + cavity interior. */
  full: boolean;
  teeth: boolean;
  gums: boolean;
  cavity: boolean; // palate, inner cheeks, throat wall, floor
  toothSize: number;
  /** Mesiodistal width multiplier (left-right), on top of toothSize. */
  toothWidth: number;
  /** Crown height multiplier (vertical), on top of toothSize. */
  toothHeight: number;
  /** Buccolingual length/depth multiplier (front-back), on top of toothSize. */
  toothLength: number;
  archWidth: number;
  gumHeight: number;
  enamel: number; // enamel brightness
  cavityDepth: number;
  toothColor: string;
  gumColor: string;
}

export const DEFAULT_ORAL_3D: Oral3DConfig = {
  full: false, teeth: true, gums: true, cavity: true,
  toothSize: 1, toothWidth: 1, toothHeight: 1, toothLength: 1, archWidth: 1, gumHeight: 1, enamel: 1, cavityDepth: 1,
  toothColor: '#f4ead8', gumColor: '#c25e6b',
};

export const ORAL_3D_RANGES = {
  toothSize: [0.7, 1.3, '牙齿整体大小'], toothWidth: [0.6, 1.5, '牙齿宽度（左右）'],
  toothHeight: [0.6, 1.5, '牙齿高度（牙冠）'], toothLength: [0.6, 1.5, '牙齿长度（前后厚）'], archWidth: [0.8, 1.2, '牙弓宽度'],
  gumHeight: [0.5, 1.6, '牙龈高度'], enamel: [0.7, 1.2, '牙釉亮度'],
  cavityDepth: [0.6, 1.5, '口腔深度'],
} as const;

export function clampOral3D(raw: unknown): Oral3DConfig {
  const src = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const out: Oral3DConfig = {
    ...DEFAULT_ORAL_3D,
    full: src.full === true,
    teeth: src.teeth !== false, gums: src.gums !== false, cavity: src.cavity !== false,
  };
  for (const [key, [min, max]] of Object.entries(ORAL_3D_RANGES)) {
    const n = src[key];
    if (typeof n === 'number' && Number.isFinite(n)) {
      (out as unknown as Record<string, number>)[key] = Math.max(min, Math.min(max, n));
    }
  }
  if (typeof src.toothColor === 'string' && /^#[0-9a-f]{6}$/i.test(src.toothColor)) out.toothColor = src.toothColor;
  if (typeof src.gumColor === 'string' && /^#[0-9a-f]{6}$/i.test(src.gumColor)) out.gumColor = src.gumColor;
  return out;
}

export type OralMeshKind = 'teeth-upper' | 'teeth-lower' | 'gum-upper' | 'gum-lower' | 'palate' | 'cheek' | 'throat' | 'floor';
export interface OralMesh {
  kind: OralMeshKind;
  /** [x,y,z,nx,ny,nz,u,v] per vertex, same layout as buildTongue. */
  vertices: Float32Array;
  indices: Uint16Array;
  color: string;
  gloss: number;
}

type V3 = [number, number, number];

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const lerp3 = (a: V3, b: V3, t: number): V3 => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];

class MeshBuilder {
  pos: number[] = [];
  uv: number[] = [];
  index: number[] = [];
  addGrid(cols: number, rows: number, fn: (u: number, v: number) => V3, uvFn?: (u: number, v: number) => [number, number]) {
    const base = this.pos.length / 3;
    for (let j = 0; j <= rows; j++) {
      for (let i = 0; i <= cols; i++) {
        const u = i / cols, v = j / rows;
        this.pos.push(...fn(u, v));
        this.uv.push(...(uvFn ? uvFn(u, v) : [u, v]));
      }
    }
    const stride = cols + 1;
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        const a = base + j * stride + i, b = a + stride;
        this.index.push(a, a + 1, b, a + 1, b + 1, b);
      }
    }
  }
  build(kind: OralMeshKind, color: string, gloss: number): OralMesh {
    const pos = this.pos;
    const index = Uint16Array.from(this.index);
    const normal = new Float32Array(pos.length);
    for (let t = 0; t < index.length; t += 3) {
      const a = index[t] * 3, b = index[t + 1] * 3, d = index[t + 2] * 3;
      const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
      const vx = pos[d] - pos[a], vy = pos[d + 1] - pos[a + 1], vz = pos[d + 2] - pos[a + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      for (const k of [a, b, d]) { normal[k] += nx; normal[k + 1] += ny; normal[k + 2] += nz; }
    }
    const vertices = new Float32Array((pos.length / 3) * 8);
    for (let v = 0; v < pos.length / 3; v++) {
      const p = v * 3, len = Math.hypot(normal[p], normal[p + 1], normal[p + 2]) || 1;
      vertices.set([
        pos[p], pos[p + 1], pos[p + 2], normal[p] / len, normal[p + 1] / len, normal[p + 2] / len,
        this.uv[v * 2], this.uv[v * 2 + 1],
      ], v * 8);
    }
    return { kind, vertices, indices: index, color, gloss };
  }
}

// ---- Jaw ----------------------------------------------------------------------
const HINGE_Y = 0.62, HINGE_Z = -1.05, MAX_JAW = 1.5;

/** Mandible rotation about the condyle; used by teeth, gum, floor and tongue. */
export function oralJawTransform(p: V3, jawOpen: number): V3 {
  const ang = jawOpen * 0.3;
  const dy = p[1] - HINGE_Y, dz = p[2] - HINGE_Z;
  const cos = Math.cos(ang), sin = Math.sin(ang);
  return [p[0], HINGE_Y + dy * cos - dz * sin - jawOpen * 0.04, HINGE_Z + dy * sin + dz * cos];
}

// ---- Dental arch ----------------------------------------------------------------
const MM = 0.0295;
/** Arch centreline in mm: [distance from midline, depth behind the incisors]. */
const ARCH_MM: [number, number][] = [
  [-6, 0.7], [0, 0], [6, 0.7], [11, 2.8], [17, 9], [21, 17], [24, 26], [26.5, 36], [27.5, 46], [28, 56],
];
const ARCH_SAMPLES: [number, number][] = [];
for (let i = 1; i < ARCH_MM.length - 2; i++) {
  const [p0, p1, p2, p3] = [ARCH_MM[i - 1], ARCH_MM[i], ARCH_MM[i + 1], ARCH_MM[i + 2]];
  for (let k = i === 1 ? 0 : 1; k <= 24; k++) {
    const t = k / 24;
    const f = (j: number) => 0.5 * (2 * p1[j] + (p2[j] - p0[j]) * t + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t * t
      + (3 * p1[j] - p0[j] - 3 * p2[j] + p3[j]) * t * t * t);
    ARCH_SAMPLES.push([f(0), f(1)]);
  }
}

interface ArchFrame { x: number; z: number; tx: number; tz: number; ox: number; oz: number; depth: number }

/** Returns the arch frame at signed arc length s (model units) from the midline. */
function makeArch(c: Oral3DConfig, lower: boolean): (s: number) => ArchFrame {
  // Wider teeth need a proportionally larger arch, otherwise the row is
  // pushed backward along a fixed curve instead of getting wider.
  const archScale = c.toothWidth ?? 1;
  const sx = MM * c.archWidth * archScale * (lower ? 0.93 : 1);
  const sz = MM * c.cavityDepth * archScale;
  const z0 = lower ? 0.5 - 2.2 * MM : 0.5;
  const pts = ARCH_SAMPLES.map(([x, d]) => [x * sx, z0 - d * sz]);
  const len = [0];
  for (let i = 1; i < pts.length; i++) len.push(len[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  return (s) => {
    const side = s < 0 ? -1 : 1;
    const a = Math.abs(s);
    let i = 1;
    while (i < len.length - 1 && len[i] < a) i++;
    const f = (a - len[i - 1]) / (len[i] - len[i - 1]);
    const x = mix(pts[i - 1][0], pts[i][0], f), z = mix(pts[i - 1][1], pts[i][1], f);
    // Tangents blend toward the symmetric midline direction to avoid a crease.
    const j = Math.min(Math.max(i, 2), pts.length - 3);
    let tx = pts[j + 2][0] - pts[j - 2][0], tz = pts[j + 2][1] - pts[j - 2][1];
    const l = Math.hypot(tx, tz) || 1;
    tx /= l; tz /= l;
    const k = smooth(0, 0.08, a);
    const dx = mix(1, tx, k), dz = tz * k, dl = Math.hypot(dx, dz);
    // Tangent always points toward +x; the outward normal is perpendicular.
    return { x: side * x, z, tx: dx / dl, tz: (side * dz) / dl, ox: (-side * dz) / dl, oz: dx / dl, depth: z0 - z };
  };
}

// ---- Teeth ----------------------------------------------------------------------
type ToothType = 'i' | 'c' | 'p' | 'm';
/** [mesiodistal width, crown height, buccolingual depth] in mm, midline outward. */
const TEETH: Record<'upper' | 'lower', [number, number, number, ToothType][]> = {
  upper: [[8.5, 10.5, 7, 'i'], [6.5, 9, 6.2, 'i'], [7.6, 10, 8, 'c'], [7, 8.5, 9, 'p'], [6.8, 8, 9, 'p'], [10, 7.5, 11, 'm'], [9, 7, 11, 'm']],
  lower: [[5.3, 9, 6, 'i'], [5.9, 9.5, 6.4, 'i'], [6.9, 9.8, 7.3, 'c'], [7, 8.5, 7.7, 'p'], [7.1, 8, 8, 'p'], [11, 7.5, 10.5, 'm'], [10.5, 7, 10, 'm']],
};
/** Incisal edges at rest: a slight overbite around the occlusal plane. */
const UPPER_EDGE_Y = 0.105, LOWER_EDGE_Y = 0.165;

interface ToothSpec { k: number; side: number; type: ToothType; s: number; w: number; h: number; d: number; neckY: number }

function layoutTeeth(c: Oral3DConfig, lower: boolean): ToothSpec[] {
  const arch = makeArch(c, lower);
  const out: ToothSpec[] = [];
  for (const side of [-1, 1]) {
    let s = 0;
    TEETH[lower ? 'lower' : 'upper'].forEach(([wm, hm, dm, type], k) => {
      const w = wm * MM * c.toothSize * (c.toothWidth ?? 1), h = hm * MM * c.toothSize * (c.toothHeight ?? 1), d = dm * MM * c.toothSize * (c.toothLength ?? 1);
      const mid = s + w / 2;
      s += w;
      // Curve of Spee: the occlusal line rises toward the molars.
      const spee = 0.07 * Math.pow(arch(mid).depth / 1.3, 2);
      const lift = !lower && k === 1 ? 0.012 : 0; // upper laterals sit a little higher
      out.push({
        k, side, type, s: side * mid, w, h, d,
        neckY: lower ? LOWER_EDGE_Y - h + spee : UPPER_EDGE_Y + h + spee + lift,
      });
    });
  }
  return out;
}

const EXPONENT: Record<ToothType, number> = { i: 3, c: 2.3, p: 2.6, m: 3.4 };

/** Occlusal profile as a fraction of crown height; X mesiodistal, Z labial(+), both -1..1. */
function occlusal(type: ToothType, k: number, X: number, Z: number): number {
  if (type === 'i') {
    const corner = Math.pow(Math.abs(X), 4);
    const lobes = Math.sin(X * Math.PI * 1.55);
    return 1 - (k === 1 ? 0.11 : 0.06) * corner - 0.009 * lobes * lobes - 0.018 * Z * Z;
  }
  if (type === 'c') return 1.02 - 0.2 * Math.pow(Math.abs(X), 1.4);
  if (type === 'p') {
    const cusp = (cz: number, amp: number) => amp * Math.exp(-(X * X) / 0.34 - ((Z - cz) * (Z - cz)) / 0.14);
    return 0.85 + cusp(0.55, 0.16) + cusp(-0.55, 0.11);
  }
  let y = 0.86;
  for (const cx of [-0.48, 0.48]) {
    for (const cz of [-0.52, 0.52]) {
      y += (cz > 0 ? 0.14 : 0.11) * Math.exp(-((X - cx) * (X - cx) + (Z - cz) * (Z - cz)) / 0.13);
    }
  }
  const fissure = Math.exp(-X * X * 65) + Math.exp(-Z * Z * 80);
  return y - 0.024 * fissure * (1 - smooth(0.45, 0.95, Math.hypot(X, Z)));
}

function addTooth(mb: MeshBuilder, c: Oral3DConfig, t: ToothSpec, lower: boolean) {
  const f = makeArch(c, lower)(t.s);
  // Small, repeatable irregularities so the row never looks stamped out.
  const jitter = (n: number) => (((t.k * 7 + (t.side + 3) * 13 + n * 29 + (lower ? 5 : 0)) % 11) - 5) / 5;
  const rot = jitter(1) * 0.045;
  const cr = Math.cos(rot), sr = Math.sin(rot);
  const tx = f.tx * cr + f.ox * sr, tz = f.tz * cr + f.oz * sr;
  const ox = f.ox * cr - f.tx * sr, oz = f.oz * cr - f.tz * sr;
  const dir = lower ? 1 : -1;
  const front = t.type === 'i' || t.type === 'c';
  const exp = 2 / EXPONENT[t.type];
  const a1 = (t.w / 2) * 1.01, b0 = t.d / 2;

  /** Cross-section half sizes at crown fraction v (negative v is the hidden root). */
  const section = (v: number): [number, number] => {
    const neck = front ? 0.72 : 0.82;
    const wide = v < 0 ? neck * (1 + 0.5 * v) : mix(neck, 1, smooth(0, 0.62, v)) - 0.05 * smooth(0.75, 1, v);
    const deep = v < 0 ? 0.88 * (1 + 0.5 * v)
      : t.type === 'i' ? 0.88 + 0.1 * Math.sin(Math.PI * clamp01(v * 2)) - 0.62 * smooth(0.2, 1, v)
        : t.type === 'c' ? 0.92 + 0.08 * Math.sin(Math.PI * clamp01(v * 1.6)) - 0.5 * smooth(0.35, 1, v)
          : 0.88 + 0.14 * Math.sin(Math.PI * clamp01(v)) - 0.08 * smooth(0.8, 1, v);
    const round = v > 0.86 ? 1 - 0.13 * Math.pow((v - 0.86) / 0.14, 2) : 1;
    return [a1 * wide * round, b0 * deep * round];
  };
  /** Local (mesiodistal, labial) offsets on the outline at angle th and fraction v. */
  const outline = (th: number, v: number): [number, number] => {
    const [a, b] = section(v);
    const cos = Math.cos(th), sin = Math.sin(th);
    const lx = a * Math.sign(cos) * Math.pow(Math.abs(cos), exp);
    let lz = b * Math.sign(sin) * Math.pow(Math.abs(sin), exp);
    if (front && lz > 0) {
      const lateral = lx / a;
      const ridge = Math.cos(lateral * Math.PI * (t.type === 'i' ? 3 : 1));
      lz *= 1 + (t.type === 'i' ? 0.024 : 0.065) * ridge * (1 - lateral * lateral) * smooth(0, 0.35, v);
    }
    // Incisors and canines are scooped on the tongue side.
    if (front && lz < 0) lz *= 1 - 0.4 * smooth(0.25, 0.65, v) * (1 - smooth(0.82, 1, v)) * (1 - (lx / a) ** 2);
    return [lx, lz];
  };
  const shift = (v: number) => (front ? b0 * 0.22 * smooth(0.25, 1, v) : 0) + jitter(2) * 0.004;
  const place = (lx: number, lz: number, frac: number, v: number): V3 => {
    const z = lz + shift(v);
    return [f.x + tx * lx + ox * z, t.neckY + dir * frac * t.h, f.z + tz * lx + oz * z];
  };

  const ROWS = [-0.28, -0.1, 0, 0.1, 0.22, 0.36, 0.5, 0.64, 0.76, 0.86, 0.93, 0.975, 1];
  const AROUND = 28;
  const rowV = (v: number) => ROWS[Math.round(v * (ROWS.length - 1))];
  const height = (lx: number, lz: number) => occlusal(t.type, t.k, lx / section(1)[0], lz / section(1)[1]);
  mb.addGrid(AROUND, ROWS.length - 1, (u, vn) => {
    const v = rowV(vn);
    const th = u * Math.PI * 2;
    const [lx, lz] = outline(th, v);
    const top = height(...outline(th, 1));
    const frac = v <= 0.6 ? v : 0.6 + ((v - 0.6) / 0.4) * (top - 0.6);
    return place(lx, lz, frac, v);
  }, (u, vn) => [outline(u * Math.PI * 2, rowV(vn))[0] / a1, Math.max(0, rowV(vn))]);
  // Occlusal surface / incisal edge. uv.x >= 2 marks it and encodes fissure depth.
  mb.addGrid(AROUND, 7, (u, v) => {
    const [lx, lz] = outline(u * Math.PI * 2, 1);
    const r = 1 - v;
    return place(lx * r, lz * r, height(lx * r, lz * r), 1);
  }, (u, v) => {
    const [lx, lz] = outline(u * Math.PI * 2, 1);
    const h = height(lx * (1 - v), lz * (1 - v));
    return [2 + (front ? 0 : clamp01((1 - h) * 6)), 1];
  });
}

// ---- Gums ---------------------------------------------------------------------
const GUM_ROWS = 8;

/** Gum surface at arc length s; row 0 = labial fold, 5 = between teeth, 8 = lingual edge. */
function makeGum(c: Oral3DConfig, lower: boolean) {
  const arch = makeArch(c, lower);
  const right = layoutTeeth(c, lower).filter((t) => t.side > 0);
  const end = right[right.length - 1].s + right[right.length - 1].w / 2 + 0.05;
  const root = lower ? -1 : 1;
  const point = (s: number, row: number): V3 => {
    const a = Math.abs(s);
    let i = 0;
    while (i < right.length - 1 && a > right[i].s + right[i].w / 2) i++;
    const own = right[i];
    const u = Math.max(-1, Math.min(1, (a - own.s) / (own.w / 2)));
    // Neck height, thickness and crown height blend between neighbouring teeth.
    const next = right[Math.max(0, Math.min(right.length - 1, i + (u > 0 ? 1 : -1)))];
    const k = smooth(0, 1, Math.abs(u)) * 0.5;
    const neck = mix(own.neckY, next.neckY, k), h = mix(own.h, next.h, k);
    const b = mix(own.d, next.d, k) * 0.45;
    const papilla = smooth(0.32, 1, Math.abs(u)) ** 2;
    const margin = -h * (0.07 + 0.3 * papilla) * Math.max(0.5, Math.min(1.4, c.gumHeight));
    const edge = b * (1 - 0.34 * papilla) + 0.006;
    // Each root makes a soft ridge under the gum, strongest at the canines.
    const ridge = 0.02 * (1 - u * u) * (own.type === 'c' ? 1.8 : 1);
    const g = c.gumHeight;
    const profile: [number, number][] = [
      [b + 0.1, 0.27 * g], [b + 0.055 + ridge * 0.5, 0.19 * g], [b + 0.036 + ridge, 0.1 * g],
      [b + 0.028, margin + 0.045], [edge, margin],
      [0, mix(0.05, margin - 0.006, papilla)],
      [-edge, margin], [-(b + 0.03), 0.075 * g], [-(b + 0.06), 0.17 * g],
    ];
    const r = Math.max(0, Math.min(GUM_ROWS - 1e-6, row));
    const r0 = Math.floor(r), t = r - r0;
    const off = mix(profile[r0][0], profile[r0 + 1][0], t);
    const y = neck + root * mix(profile[r0][1], profile[r0 + 1][1], t);
    const fr = arch(s);
    return [fr.x + fr.ox * off, y, fr.z + fr.oz * off];
  };
  return { point, end };
}

function buildArchMeshes(c: Oral3DConfig, lower: boolean): OralMesh[] {
  const meshes: OralMesh[] = [];
  const name = lower ? 'lower' : 'upper';
  if (c.gums) {
    const { point, end } = makeGum(c, lower);
    const mb = new MeshBuilder();
    // uv.y: 0 labial fold, 0.5 gum margin, 1 lingual edge (drives the tissue colour).
    mb.addGrid(192, 22, (u, v) => {
      const row = v < 0.5 ? v * 10 : 5 + (v - 0.5) * 6;
      return point((u * 2 - 1) * end, row);
    });
    // Close the top of the ridge between the labial fold and the lingual edge.
    mb.addGrid(96, 4, (u, v) => {
      const s = (u * 2 - 1) * end;
      const p = lerp3(point(s, 0), point(s, GUM_ROWS), v);
      return [p[0], p[1] + (lower ? -0.03 : 0.03) * Math.sin(Math.PI * v), p[2]];
    }, () => [0, 0.08]);
    meshes.push(mb.build(lower ? 'gum-lower' : 'gum-upper', c.gumColor, 0.2));
  }
  if (c.teeth) {
    const mb = new MeshBuilder();
    for (const t of layoutTeeth(c, lower)) addTooth(mb, c, t, lower);
    meshes.push(mb.build(`teeth-${name}` as OralMeshKind, c.toothColor, 0.6));
  }
  return meshes;
}

// ---- Soft tissue --------------------------------------------------------------
function buildSoftTissue(c: Oral3DConfig): { fixed: OralMesh[]; floor: OralMesh[] } {
  const upper = makeGum(c, false), lower = makeGum(c, true);
  const backZ = -1.16 * c.cavityDepth;

  // Hard palate between the two lingual gum edges, with raphe and rugae.
  const hard = (u: number, v: number): V3 => {
    const s = v * upper.end;
    const p = lerp3(upper.point(-s, GUM_ROWS), upper.point(s, GUM_ROWS), (u + 1) / 2);
    const vault = 0.17 * smooth(0, 0.6, v) * Math.pow(Math.max(0, 1 - u * u), 0.8);
    const au = Math.abs(u);
    const ruga = 0.012 * Math.max(0, Math.sin(v * 44 + au * 4)) * smooth(0.06, 0.2, au) * (1 - smooth(0.6, 0.9, au))
      * smooth(0.08, 0.18, v) * (1 - smooth(0.34, 0.48, v));
    const raphe = 0.009 * Math.exp(-u * u * 200) * Math.sin(Math.PI * v);
    return [p[0], p[1] + vault - ruga - raphe, p[2]];
  };
  const palate = new MeshBuilder();
  palate.addGrid(40, 48, (u, v) => hard(u * 2 - 1, v), (u, v) => [u, v * 0.7]);
  // Soft palate sloping down and back, free edge arched around the uvula.
  const soft = (u: number, v: number): V3 => {
    const x = u * 2 - 1;
    const free: V3 = [x * 0.5 * c.archWidth, 0.34 - 0.16 * x * x + 0.05 * Math.exp(-((Math.abs(x) - 0.35) ** 2) / 0.03), backZ + 0.12];
    const p = lerp3(hard(x, 1), free, v);
    return [p[0], p[1] + 0.05 * Math.sin(Math.PI * v) * (1 - x * x), p[2]];
  };
  palate.addGrid(40, 12, soft, (u, v) => [u, 0.7 + v * 0.3]);
  const tip = soft(0.5, 1);
  palate.addGrid(14, 10, (u, v) => {
    const r = 0.042 * Math.sin(Math.PI * Math.min(0.97, 0.18 + v * 0.8)) * (0.7 + 0.5 * v);
    const a = u * Math.PI * 2;
    return [tip[0] + Math.cos(a) * r, tip[1] + 0.02 - v * 0.17, tip[2] + Math.sin(a) * r];
  }, () => [0.2, 1]);

  const throat = new MeshBuilder();
  throat.addGrid(24, 16, (u, v) => {
    const x = u * 2 - 1;
    return [x * 0.86 * c.archWidth, 0.62 - v * 1.3, backZ - 0.14 * (1 - x * x) + 0.18 * x * x];
  });
  // Palatoglossal arches framing the opening to the throat.
  for (const side of [-1, 1]) {
    throat.addGrid(10, 18, (u, v) => {
      const a = u * Math.PI * 2;
      const cx = side * c.archWidth * (0.3 + 0.38 * Math.sin((Math.PI / 2) * Math.min(1, v * 1.4)) - 0.08 * smooth(0.65, 1, v));
      const cy = 0.4 - v * 0.62;
      const cz = backZ + 0.2 + 0.16 * v * v;
      const r = 0.045 + 0.02 * Math.sin(Math.PI * v);
      return [cx + Math.cos(a) * r, cy + Math.cos(a) * r * 0.4 * -side, cz + Math.sin(a) * r];
    }, () => [0.9, 1]);
  }

  // Floor of mouth: welded to the lower lingual gum edge, sagging under the tongue.
  const floor = new MeshBuilder();
  floor.addGrid(32, 32, (u, v) => {
    const s = v * lower.end;
    const p = lerp3(lower.point(-s, GUM_ROWS), lower.point(s, GUM_ROWS), u);
    const x = u * 2 - 1;
    return [p[0], p[1] - 0.2 * smooth(0, 0.35, v) * Math.pow(Math.max(0, 1 - x * x), 0.7), p[2]];
  });
  floor.addGrid(32, 8, (u, v) => {
    const x = u * 2 - 1;
    const p = lerp3(lower.point(-lower.end, GUM_ROWS), lower.point(lower.end, GUM_ROWS), u);
    const back: V3 = [x * 0.5 * c.archWidth, -0.16, backZ];
    const q = lerp3([p[0], p[1] - 0.2 * Math.pow(Math.max(0, 1 - x * x), 0.7), p[2]], back, v);
    return q;
  });

  return {
    fixed: [palate.build('palate', '#c67478', 0.3), throat.build('throat', '#7c2f38', 0.2)],
    floor: [floor.build('floor', '#a94a55', 0.45)],
  };
}

/** Buccal mucosa stretching between the upper and lower gum folds. */
function buildCheeks(c: Oral3DConfig, jaw: number): OralMesh[] {
  const upper = makeGum(c, false), lower = makeGum(c, true);
  return [-1, 1].map((side) => {
    const mb = new MeshBuilder();
    mb.addGrid(30, 14, (u, v) => {
      const t = Math.min(1, u / 0.82);
      const a = upper.point(side * mix(0.4, 1, t) * upper.end, 0);
      const b = oralJawTransform(lower.point(side * mix(0.4, 1, t) * lower.end, 0), jaw);
      const p = lerp3(a, b, v);
      p[0] += side * 0.08 * Math.sin(Math.PI * v) * smooth(0, 0.2, u);
      // Behind the last molars the cheek turns in to meet the throat wall.
      const back = smooth(0.82, 1, u);
      return lerp3(p, [side * 0.8 * c.archWidth, 0.55 - v * 1.1, -0.98 * c.cavityDepth], back);
    });
    return mb.build('cheek', '#9d414c', 0.4);
  });
}

// ---- Assembly -------------------------------------------------------------------
interface RestMeshes { upper: OralMesh[]; lower: OralMesh[] }
let cacheKey = '';
let cache: RestMeshes | null = null;

/** Geometry that only depends on the config; the lower jaw is stored at rest. */
function restMeshes(c: Oral3DConfig): RestMeshes {
  const key = JSON.stringify(c);
  if (cache && key === cacheKey) return cache;
  const soft = c.cavity ? buildSoftTissue(c) : { fixed: [], floor: [] };
  cacheKey = key;
  cache = {
    upper: [...soft.fixed, ...buildArchMeshes(c, false)],
    lower: [...soft.floor, ...buildArchMeshes(c, true)],
  };
  return cache;
}

function movedByJaw(m: OralMesh, jaw: number): OralMesh {
  const vertices = m.vertices.slice();
  const cos = Math.cos(jaw * 0.3), sin = Math.sin(jaw * 0.3);
  for (let i = 0; i < vertices.length; i += 8) {
    const p = oralJawTransform([vertices[i], vertices[i + 1], vertices[i + 2]], jaw);
    const ny = vertices[i + 4], nz = vertices[i + 5];
    vertices[i] = p[0]; vertices[i + 1] = p[1]; vertices[i + 2] = p[2];
    vertices[i + 4] = ny * cos - nz * sin;
    vertices[i + 5] = ny * sin + nz * cos;
  }
  return { ...m, vertices };
}

/** All oral-interior meshes for one frame. jawOpen 0..1.5 drives the mandible. */
export function buildOral3D(c: Oral3DConfig, jawOpen: number): OralMesh[] {
  const jaw = Math.max(0, Math.min(MAX_JAW, jawOpen));
  const rest = restMeshes(c);
  return [
    ...rest.upper,
    ...rest.lower.map((m) => movedByJaw(m, jaw)),
    ...(c.cavity ? buildCheeks(c, jaw) : []),
  ];
}

// ---- Registration with the 2D face --------------------------------------------
/** Camera pitch used on the stage: nearly head-on, slightly from above. */
export const ORAL_STAGE_PITCH = 0.1;

/** Screen height (model units, up positive) of a point; mirrors the vertex shader. */
function projectY(p: V3, pitch: number): number {
  const z = p[2] + 0.1;
  const y = Math.cos(pitch) * p[1] - Math.sin(pitch) * z;
  return y / (1 - (Math.sin(pitch) * p[1] + Math.cos(pitch) * z) * 0.18);
}

function incisorEdge(c: Oral3DConfig, lower: boolean): V3 {
  const t = layoutTeeth(c, lower).find((tooth) => tooth.k === 0 && tooth.side > 0)!;
  const f = makeArch(c, lower)(t.s);
  return [f.x, t.neckY + (lower ? t.h : -t.h), f.z + (t.d / 2) * 0.2];
}

export function upperIncisorScreenY(c: Oral3DConfig): number {
  return projectY(incisorEdge(c, false), ORAL_STAGE_PITCH);
}

/** Jaw opening whose incisor gap on screen equals `gap` (model units). */
export function solveOralJaw(c: Oral3DConfig, gap: number): number {
  const top = upperIncisorScreenY(c);
  const edge = incisorEdge(c, true);
  let lo = 0, hi = MAX_JAW;
  for (let i = 0; i < 16; i++) {
    const mid = (lo + hi) / 2;
    if (top - projectY(oralJawTransform(edge, mid), ORAL_STAGE_PITCH) < gap) lo = mid;
    else hi = mid;
  }
  return lo;
}

/** Lowest point of the lower incisors — drops monotonically as the jaw opens. */
export function lowerIncisorY(c: Oral3DConfig, jawOpen: number): number {
  return oralJawTransform(incisorEdge(c, true), Math.max(0, Math.min(1, jawOpen)))[1];
}
