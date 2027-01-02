// Parametric 3D tongue: configuration and pure geometry (no WebGL here).

export interface Tongue3DConfig {
  enabled: boolean;
  width: number; length: number; thickness: number;
  tip: number;      // 0 broad .. 1 pointed
  groove: number;   // median sulcus
  arch: number;     // resting dorsum height
  curl: number;     // tip down(-) / up(+) offset
  protrude: number; // forward offset
  offsetY: number;  // placement inside the mouth, up positive
  size: number;     // on-screen scale
  gloss: number; papillae: number;
  color: string;    // #rrggbb
}

export const DEFAULT_TONGUE_3D: Tongue3DConfig = {
  enabled: false, width: 1, length: 1, thickness: 1, tip: 0.35, groove: 0.5, arch: 0.3,
  curl: 0, protrude: 0, offsetY: 0, size: 1, gloss: 0.35, papillae: 0.35, color: '#b4545c',
};

export const TONGUE_3D_RANGES = {
  width: [0.6, 1.5, '宽度'], length: [0.6, 1.5, '长度'], thickness: [0.5, 1.8, '厚度'],
  tip: [0, 1, '舌尖尖度'], groove: [0, 1, '中线沟'], arch: [0, 1, '舌背拱起'],
  curl: [-1, 1, '舌尖卷曲'], protrude: [0, 1, '前伸'], offsetY: [-0.5, 0.5, '上下位置'],
  size: [0.6, 1.5, '整体大小'], gloss: [0, 1, '湿润高光'], papillae: [0, 1, '舌面颗粒'],
} as const;

export function clampTongue3D(raw: unknown): Tongue3DConfig {
  const src = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const out: Tongue3DConfig = { ...DEFAULT_TONGUE_3D, enabled: src.enabled === true };
  for (const [key, [min, max]] of Object.entries(TONGUE_3D_RANGES)) {
    const n = src[key];
    if (typeof n === 'number' && Number.isFinite(n)) {
      (out as unknown as Record<string, number>)[key] = Math.max(min, Math.min(max, n));
    }
  }
  if (typeof src.color === 'string' && /^#[0-9a-f]{6}$/i.test(src.color)) out.color = src.color;
  return out;
}

/** Speech pose from the phoneme timeline, all 0..1 except curl (-1..1). */
export interface TonguePose { lift: number; curl: number; blade: number; back: number; protrude: number }

export const TONGUE_ALONG = 40;
export const TONGUE_AROUND = 40;

const smooth = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * Closed muscular surface swept from the root (s = 0, back) to the tip (s = 1, front).
 * x right, y up, z toward the viewer. Returns [x, y, z, nx, ny, nz, s, across] per vertex.
 */
export function buildTongue(c: Tongue3DConfig, pose: TonguePose): { vertices: Float32Array; indices: Uint16Array } {
  const cols = TONGUE_AROUND + 1, rows = TONGUE_ALONG + 1;
  const pos = new Float32Array(rows * cols * 3);
  const curl = Math.max(-1, Math.min(1, pose.curl + c.curl));
  const reach = Math.min(1, pose.protrude + c.protrude);
  for (let j = 0; j < rows; j++) {
    const s = j / TONGUE_ALONG;
    // Blunt root, full blade, rounded-to-pointed tip.
    const front = smooth(0.55, 1, s);
    const taper = Math.sqrt(Math.max(0, 1 - Math.pow(front, 2.4 - 1.5 * c.tip)));
    const half = 0.8 * c.width * taper * (0.86 + 0.14 * smooth(0, 0.35, s));
    const thick = 0.24 * c.thickness * Math.sqrt(Math.max(0, 1 - front ** 4)) * (1 - 0.3 * front);
    const tipLift = smooth(0.6, 1, s) ** 2 * (pose.lift * 0.45 + curl * 0.35);
    const dorsum = Math.sin(Math.PI * Math.min(1, s * 1.15)) * c.arch * 0.22
      + Math.exp(-(((s - 0.72) / 0.17) ** 2)) * pose.blade * 0.22
      + Math.exp(-(((s - 0.28) / 0.22) ** 2)) * pose.back * 0.32;
    const y = dorsum + tipLift;
    const z = -1.1 + s * 1.45 * c.length + reach * 0.55 * smooth(0.35, 1, s) - Math.max(0, curl) * smooth(0.82, 1, s) * 0.18;
    for (let i = 0; i < cols; i++) {
      const a = (i / TONGUE_AROUND) * Math.PI * 2;
      const across = Math.cos(a), up = Math.sin(a);
      // Flattened superellipse: broad dorsum, softer rounded edges than an oval.
      const x = half * Math.sign(across) * Math.pow(Math.abs(across), 0.8);
      const sulcus = up > 0 ? c.groove * 0.09 * Math.exp(-((across / 0.16) ** 2)) * Math.sin(Math.PI * s) * up : 0;
      pos.set([x, y + up * thick * (up > 0 ? 1 : 0.8) - sulcus, z], (j * cols + i) * 3);
    }
  }
  const index = new Uint16Array(TONGUE_ALONG * TONGUE_AROUND * 6);
  let n = 0;
  for (let j = 0; j < TONGUE_ALONG; j++) {
    for (let i = 0; i < TONGUE_AROUND; i++) {
      const a = j * cols + i, b = a + cols;
      index.set([a, a + 1, b, a + 1, b + 1, b], n);
      n += 6;
    }
  }
  // Area-weighted vertex normals.
  const normal = new Float32Array(pos.length);
  for (let t = 0; t < index.length; t += 3) {
    const [a, b, d] = [index[t] * 3, index[t + 1] * 3, index[t + 2] * 3];
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
    const vx = pos[d] - pos[a], vy = pos[d + 1] - pos[a + 1], vz = pos[d + 2] - pos[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    for (const k of [a, b, d]) { normal[k] += nx; normal[k + 1] += ny; normal[k + 2] += nz; }
  }
  const vertices = new Float32Array(rows * cols * 8);
  for (let v = 0; v < rows * cols; v++) {
    const p = v * 3, len = Math.hypot(normal[p], normal[p + 1], normal[p + 2]) || 1;
    vertices.set([
      pos[p], pos[p + 1], pos[p + 2], normal[p] / len, normal[p + 1] / len, normal[p + 2] / len,
      Math.floor(v / cols) / TONGUE_ALONG, (v % cols) / TONGUE_AROUND,
    ], v * 8);
  }
  return { vertices, indices: index };
}
