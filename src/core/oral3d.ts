// Parametric 3D teeth, gums and oral-cavity interior (pure geometry, no WebGL).
//
// Coordinate frame matches tongue3d: x right, y up, z toward the viewer.
// The tongue root sits near z=-1.1 and its tip near z=0.35; the dental
// arches wrap around it with the incisors at z≈0.48. The lower arch is
// driven by jawOpen (0 closed .. 1 wide) rotating down/back about a hinge
// behind the molars, like the mandible.

export interface Oral3DConfig {
  /** Whole mouth in 3D: tongue + teeth + gums + cavity interior. */
  full: boolean;
  teeth: boolean;
  gums: boolean;
  cavity: boolean; // palate, inner cheeks, throat wall, floor
  toothSize: number;
  archWidth: number;
  gumHeight: number;
  enamel: number; // enamel brightness
  cavityDepth: number;
  toothColor: string;
  gumColor: string;
}

export const DEFAULT_ORAL_3D: Oral3DConfig = {
  full: false, teeth: true, gums: true, cavity: true,
  toothSize: 1, archWidth: 1, gumHeight: 1, enamel: 1, cavityDepth: 1,
  toothColor: '#f4ead8', gumColor: '#c25e6b',
};

export const ORAL_3D_RANGES = {
  toothSize: [0.7, 1.3, '牙齿大小'], archWidth: [0.8, 1.2, '牙弓宽度'],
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

/** Accumulates quads from parametric grids / rings, then computes normals. */
class MeshBuilder {
  pos: number[] = [];
  uv: number[] = [];
  index: number[] = [];
  addGrid(cols: number, rows: number, fn: (u: number, v: number) => V3, flip = false) {
    const base = this.pos.length / 3;
    for (let j = 0; j <= rows; j++) {
      for (let i = 0; i <= cols; i++) {
        const p = fn(i / cols, j / rows);
        this.pos.push(p[0], p[1], p[2]);
        this.uv.push(i / cols, j / rows);
      }
    }
    const stride = cols + 1;
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        const a = base + j * stride + i, b = a + stride;
        if (flip) this.index.push(a, b, a + 1, a + 1, b, b + 1);
        else this.index.push(a, a + 1, b, a + 1, b + 1, b);
      }
    }
  }
  build(kind: OralMeshKind, color: string, gloss: number): OralMesh {
    const pos = Float32Array.from(this.pos);
    const index = Uint16Array.from(this.index);
    const normal = new Float32Array(pos.length);
    for (let t = 0; t < index.length; t += 3) {
      const [a, b, d] = [index[t] * 3, index[t + 1] * 3, index[t + 2] * 3];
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

const TEETH_PER_ARCH = 14;

/** Arch curve point + outward normal at t in [-1,1] (0 = midline incisors). */
function archPoint(c: Oral3DConfig, t: number, lower: boolean): { p: V3; out: V3; tan: V3 } {
  const a = t * 1.28;
  const rx = 0.84 * c.archWidth * (lower ? 0.94 : 1);
  const rz = 1.02 * c.cavityDepth;
  const x = Math.sin(a) * rx;
  const z = 0.5 - (1 - Math.cos(a)) * rz;
  // Outward normal of the ellipse-ish curve, tangent perpendicular in xz.
  let ox = Math.sin(a) / rx, oz = Math.cos(a) / rz;
  const ol = Math.hypot(ox, oz) || 1;
  ox /= ol; oz /= ol;
  return { p: [x, 0, z], out: [ox, 0, oz], tan: [oz, 0, -ox] };
}

/** Mandible hinge: lower arch rotates down/back as the jaw opens. */
function jawTransform(p: V3, jawOpen: number): V3 {
  const ang = jawOpen * 0.42; // ~24 degrees at full open
  const hy = 0.32, hz = -0.95; // condyle hinge behind/above molars
  const dy = p[1] - hy, dz = p[2] - hz;
  const cos = Math.cos(ang), sin = Math.sin(ang);
  return [p[0], hy + dy * cos - dz * sin - jawOpen * 0.06, hz + dy * sin + dz * cos];
}

interface ToothShape { w: number; h: number; d: number; point: number; cusp: number }
function toothShape(t: number, lower: boolean): ToothShape {
  const k = Math.abs(t) * (TEETH_PER_ARCH / 2); // 0.5 central .. 6.5 last molar
  if (k < 1) return { w: lower ? 0.085 : 0.115, h: lower ? 0.24 : 0.3, d: 0.07, point: 0, cusp: 0 }; // central incisor
  if (k < 2) return { w: lower ? 0.09 : 0.1, h: lower ? 0.25 : 0.28, d: 0.07, point: 0.1, cusp: 0 }; // lateral
  if (k < 3) return { w: 0.105, h: lower ? 0.3 : 0.34, d: 0.09, point: 1, cusp: 0 }; // canine
  if (k < 5) return { w: 0.11, h: 0.26, d: 0.11, point: 0.25, cusp: 0.5 }; // premolar
  return { w: 0.135, h: 0.24, d: 0.14, point: 0, cusp: 1 }; // molar
}

function buildTeeth(c: Oral3DConfig, lower: boolean, jawOpen: number): OralMesh {
  const mb = new MeshBuilder();
  const dir = lower ? 1 : -1; // crowns point up (lower) / down (upper)
  const neckY = lower ? -0.14 : 0.46;
  for (let i = 0; i < TEETH_PER_ARCH; i++) {
    const t = (i / (TEETH_PER_ARCH - 1)) * 2 - 1;
    const { p, out, tan } = archPoint(c, t * 0.96, lower);
    const s = toothShape(t, lower);
    const w = s.w * c.toothSize, h = s.h * c.toothSize, d = s.d * c.toothSize;
    // Rings from gumline (v=0) to biting edge (v=1): neck narrows, crown
    // bulges, edge tapers; canines converge to a point, molars get cusps.
    const toothPoint = (u: number, v: number): V3 => {
      const a = u * Math.PI * 2;
      const across = Math.cos(a), depth = Math.sin(a);
      const bulge = 0.78 + 0.3 * Math.sin(Math.PI * Math.min(1, v * 1.15));
      const edgeTaper = 1 - (0.25 + 0.55 * s.point) * Math.max(0, v - 0.72) / 0.28;
      const lx = Math.sign(across) * Math.pow(Math.abs(across), 0.72) * w * bulge * edgeTaper;
      const lz = depth * d * bulge * (1 - 0.35 * Math.max(0, v - 0.7) / 0.3);
      let ly = neckY + dir * v * h;
      // Molar/premolar cusps: biting edge undulates with two bumps.
      ly += dir * s.cusp * 0.035 * c.toothSize * Math.pow(Math.abs(Math.cos(a)), 2) * Math.pow(v, 6);
      // Incisal edge slightly rounded front-to-back.
      ly -= dir * 0.02 * c.toothSize * Math.pow(Math.abs(depth), 3) * Math.pow(v, 8);
      let pt: V3 = [
        p[0] + tan[0] * lx + out[0] * lz,
        ly,
        p[2] + tan[2] * lx + out[2] * lz,
      ];
      if (lower) pt = jawTransform(pt, jawOpen);
      return pt;
    };
    mb.addGrid(14, 6, toothPoint, lower);
    // Cap the biting edge so molars are not hollow tubes from above.
    const center: V3 = [p[0], neckY + dir * h, p[2]];
    const cappedCenter = lower ? jawTransform(center, jawOpen) : center;
    mb.addGrid(14, 1, (u, v) => {
      const rim = toothPoint(u, 1);
      return [
        rim[0] + (cappedCenter[0] - rim[0]) * v,
        rim[1] + (cappedCenter[1] - rim[1]) * v,
        rim[2] + (cappedCenter[2] - rim[2]) * v,
      ];
    }, !lower);
  }
  return mb.build(lower ? 'teeth-lower' : 'teeth-upper', c.toothColor, 0.55);
}

function buildGum(c: Oral3DConfig, lower: boolean, jawOpen: number): OralMesh {
  const mb = new MeshBuilder();
  const dir = lower ? 1 : -1;
  const centerY = (lower ? -0.22 : 0.5);
  // Tube swept along the arch; radius scallops at each tooth neck so the
  // margin rises between teeth (papilla) and dips over each crown.
  mb.addGrid(72, 14, (u, v) => {
    const t = u * 2 - 1;
    const { p, out } = archPoint(c, t * 0.99, lower);
    const scallop = 0.5 + 0.5 * Math.cos(t * TEETH_PER_ARCH * Math.PI);
    const a = v * Math.PI * 2;
    const ry = 0.105 * c.gumHeight * (0.82 + 0.18 * scallop);
    const rz = 0.085 * (0.9 + 0.1 * scallop);
    const y = centerY + Math.sin(a) * ry + dir * scallop * 0.035 * c.gumHeight * Math.max(0, -Math.sin(a) * dir);
    const off = Math.cos(a) * rz - 0.055;
    let pt: V3 = [p[0] + out[0] * off, y, p[2] + out[2] * off];
    if (lower) pt = jawTransform(pt, jawOpen);
    return pt;
  }, !lower);
  return mb.build(lower ? 'gum-lower' : 'gum-upper', c.gumColor, 0.3);
}

function buildCavity(c: Oral3DConfig, jawOpen: number): OralMesh[] {
  const meshes: OralMesh[] = [];
  const tissue = '#9c4a52';
  const dark = '#6e3038';
  // Hard palate: vaulted dome inside the upper arch, sloping to soft palate.
  const palate = new MeshBuilder();
  palate.addGrid(20, 16, (u, v) => {
    const x = (u * 2 - 1) * 0.72 * c.archWidth;
    const z = 0.42 - v * 1.55 * c.cavityDepth;
    const vault = 0.54 - 0.3 * Math.pow(Math.abs(u * 2 - 1), 2.2) - 0.3 * Math.pow(v, 2.4);
    return [x, vault, z];
  }, true);
  meshes.push(palate.build('palate', '#b4656d', 0.25));
  // Inner cheeks: side walls from the arch corners back to the throat.
  for (const side of [-1, 1]) {
    const cheek = new MeshBuilder();
    cheek.addGrid(14, 10, (u, v) => {
      const z = 0.02 - u * 1.2 * c.cavityDepth;
      const x = side * (0.8 * c.archWidth - 0.2 * u + 0.04 * Math.sin(v * Math.PI)) * (1 - 0.25 * Math.pow(Math.abs(v - 0.45) * 2, 2));
      const y = 0.45 - v * (0.85 + jawOpen * 0.3);
      return [x, y, z];
    }, side > 0);
    meshes.push(cheek.build('cheek', tissue, 0.2));
  }
  // Throat / pharynx back wall behind the tongue root.
  const throat = new MeshBuilder();
  throat.addGrid(18, 12, (u, v) => {
    const x = (u * 2 - 1) * 0.78 * c.archWidth;
    const y = 0.5 - v * 1.15;
    const z = -1.18 * c.cavityDepth - 0.14 * (1 - Math.pow(u * 2 - 1, 2));
    return [x, y, z];
  });
  meshes.push(throat.build('throat', dark, 0.12));
  // Floor of mouth under the tongue, follows the jaw.
  const floor = new MeshBuilder();
  floor.addGrid(16, 14, (u, v) => {
    const x = (u * 2 - 1) * 0.62 * c.archWidth;
    const z = 0.12 - v * 1.25 * c.cavityDepth;
    const y = -0.34 - 0.1 * (1 - Math.pow(u * 2 - 1, 2)) + 0.12 * v;
    return jawTransform([x, y, z], jawOpen * 0.85);
  });
  meshes.push(floor.build('floor', tissue, 0.2));
  return meshes;
}

/** All oral-interior meshes for one frame. jawOpen 0..1 drives the mandible. */
export function buildOral3D(c: Oral3DConfig, jawOpen: number): OralMesh[] {
  const jaw = Math.max(0, Math.min(1, jawOpen));
  const meshes: OralMesh[] = [];
  if (c.cavity) meshes.push(...buildCavity(c, jaw));
  if (c.gums) meshes.push(buildGum(c, false, jaw), buildGum(c, true, jaw));
  if (c.teeth) meshes.push(buildTeeth(c, false, jaw), buildTeeth(c, true, jaw));
  return meshes;
}

/** Lowest point of the lower incisors — drops monotonically as the jaw opens. */
export function lowerIncisorY(c: Oral3DConfig, jawOpen: number): number {
  const { p } = archPoint(c, 0, true);
  return jawTransform([p[0], -0.14 + toothShape(0, true).h * c.toothSize, p[2]], Math.max(0, Math.min(1, jawOpen)))[1];
}
