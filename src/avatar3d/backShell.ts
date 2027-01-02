// Back half of the head for the anchor mesh: a shell welded to the front silhouette
// (same px space, pivot and rotation), textured from a back-view photo.
//
// Feature preservation: the photo is mapped with a planar (orthographic) similarity
// transform — one uniform scale plus translation, mirrored in x — so hair parting,
// bun, ears and hairline keep their exact relative positions and proportions from
// the photo. The previous polar mapping (radius = fraction of the silhouette edge
// in each direction) warped every feature whenever the back silhouette differed in
// shape from the front one, and the shell outline was the FRONT silhouette, so
// wider/longer back hair was clipped away. Now the shell rings expand from the
// welded front rim toward the back photo's own silhouette.
import * as THREE from 'three';

export interface BackPhoto {
  rgba: Uint8ClampedArray;
  width: number;
  height: number;
  /** 1 = person, 0 = background. */
  fg: Uint8Array;
  box: { x0: number; x1: number; y0: number; y1: number };
}

/** User alignment of the back photo on the shell. dx/dy are fractions of head size. */
export interface BackAlign { scale: number; dx: number; dy: number }
export const DEFAULT_BACK_ALIGN: BackAlign = { scale: 1, dx: 0, dy: 0 };

const ANGLES = 128;
const RINGS = 40;

/** Keep only the largest connected foreground blob (drops background noise). */
export function keepLargestComponent(fg: Uint8Array, w: number, h: number): Uint8Array {
  const label = new Int32Array(w * h).fill(-1);
  const stack = new Int32Array(w * h);
  let best = -1, bestSize = 0, next = 0;
  for (let start = 0; start < w * h; start++) {
    if (!fg[start] || label[start] >= 0) continue;
    let size = 0, sp = 0;
    stack[sp++] = start;
    label[start] = next;
    while (sp > 0) {
      const i = stack[--sp];
      size++;
      const x = i % w, y = (i / w) | 0;
      if (x > 0 && fg[i - 1] && label[i - 1] < 0) { label[i - 1] = next; stack[sp++] = i - 1; }
      if (x < w - 1 && fg[i + 1] && label[i + 1] < 0) { label[i + 1] = next; stack[sp++] = i + 1; }
      if (y > 0 && fg[i - w] && label[i - w] < 0) { label[i - w] = next; stack[sp++] = i - w; }
      if (y < h - 1 && fg[i + w] && label[i + w] < 0) { label[i + w] = next; stack[sp++] = i + w; }
    }
    if (size > bestSize) { bestSize = size; best = next; }
    next++;
  }
  const out = new Uint8Array(w * h);
  if (best < 0) return out;
  for (let i = 0; i < w * h; i++) if (label[i] === best) out[i] = 1;
  return out;
}

/** Alpha if the photo is cut out, otherwise distance from the border background colour. */
export function foregroundMask(rgba: Uint8ClampedArray, w: number, h: number): Uint8Array {
  // Median border colour: robust when hair touches a corner (mean of 4 corners was not).
  const border: number[] = [];
  for (let x = 0; x < w; x += 4) { border.push(x, (h - 1) * w + x); }
  for (let y = 0; y < h; y += 4) { border.push(y * w, y * w + w - 1); }
  const cutOut = border.filter((i) => rgba[i * 4 + 3] < 128).length > border.length * 0.3;
  const bg = [0, 1, 2].map((c) => {
    const vals = border.map((i) => rgba[i * 4 + c]).sort((a, b) => a - b);
    return vals[vals.length >> 1];
  });
  const raw = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const p = i * 4;
    raw[i] = (cutOut ? rgba[p + 3] > 128
      : Math.hypot(rgba[p] - bg[0], rgba[p + 1] - bg[1], rgba[p + 2] - bg[2]) > 26) ? 1 : 0;
  }
  return keepLargestComponent(raw, w, h);
}

/** Head bounds: from the crown down to the neck's narrowest row. Long hair hides the
 *  neck, so without a neck the box extends further (1.55 widths) to keep the hair,
 *  stopping before the shoulders flare. */
export function findHeadBox(fg: Uint8Array, w: number, h: number): BackPhoto['box'] | null {
  const rows: [number, number][] = [];
  let top = -1, max = 0, neck = -1, min = Infinity, shoulder = -1;
  for (let y = 0; y < h; y++) {
    let a = -1, b = -1;
    for (let x = 0; x < w; x++) if (fg[y * w + x]) { if (a < 0) a = x; b = x; }
    rows.push([a, b]);
    const width = a < 0 ? 0 : b - a + 1;
    if (top < 0) { if (width > w * 0.03) top = y; else continue; }
    if (neck < 0) {
      // Shoulders flare well past the head/hair width: stop above them.
      if (max > 0 && width > max * 1.3 && y - top > max * 0.9) { shoulder = y; break; }
      max = Math.max(max, width);
      if (width < max * 0.85 && y - top > max * 0.6) { neck = y; min = width; }
    } else if (width < min) { min = width; neck = y; }
    else if (width > min * 1.15) break;
  }
  if (top < 0) return null;
  let y1 = neck >= 0 && neck - top < max * 1.7 ? neck : Math.round(top + max * 1.55);
  // Hair running to the shoulders: keep it all (capped so torso stays out).
  if (shoulder >= 0 && neck < 0) y1 = Math.min(shoulder - 1, Math.round(top + max * 2.2));
  else if (shoulder >= 0) y1 = Math.min(y1, shoulder - 1);
  y1 = Math.min(h - 1, y1);
  let x0 = w, x1 = 0;
  // Full head rows: lower hair/ears can be wider than the skull rows.
  for (let y = top; y <= y1; y++) {
    const [a, b] = rows[y];
    if (a >= 0) { x0 = Math.min(x0, a); x1 = Math.max(x1, b); }
  }
  return { x0, x1, y0: top, y1 };
}

export async function loadBackPhoto(file: File): Promise<BackPhoto> {
  // Respect EXIF orientation, or a phone portrait back photo lands sideways.
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    bitmap = await createImageBitmap(file);
  }
  const s = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bitmap.width * s);
  c.height = Math.round(bitmap.height * s);
  const x = c.getContext('2d', { willReadFrequently: true })!;
  x.drawImage(bitmap, 0, 0, c.width, c.height);
  bitmap.close();
  const rgba = x.getImageData(0, 0, c.width, c.height).data;
  const fg = foregroundMask(rgba, c.width, c.height);
  const box = findHeadBox(fg, c.width, c.height);
  if (!box || box.x1 - box.x0 < 32) throw new Error('No head found: use a plain background.');
  return { rgba, width: c.width, height: c.height, fg, box };
}

/** Distance from (cx, cy) to the silhouette edge in each direction. */
export function silhouette(
  inside: (x: number, y: number) => boolean, cx: number, cy: number, reach: number,
): number[] {
  return Array.from({ length: ANGLES }, (_, i) => {
    const t = (i / ANGLES) * Math.PI * 2, dx = Math.cos(t), dy = Math.sin(t);
    let r = reach;
    while (r > 2 && !inside(cx + dx * r, cy + dy * r)) r -= 2;
    return r;
  });
}

export interface ShellInput {
  front: Float32Array; // [x, y, z, edgeAlpha, outerMix] per vertex, canvas px
  mask: HTMLCanvasElement;
  face: HTMLCanvasElement;
  cx: number; cy: number; rx: number; ry: number; rz: number;
  relief: number;
}

export interface ShellCore {
  rim: number[];   // front silhouette radius per angle (head px)
  rimZ: number[];  // seam depth per angle
  cx: number; cy: number; rz: number;
  size: number;    // front texture size, for uvFront
}

/**
 * Pure shell geometry (no canvas), so feature mapping is unit-testable.
 * Planar UV: photo px = boxCentre + (-(x-cx), (y-cy)) * scale — a similarity
 * transform, so photo features keep their proportions exactly. Geometry rings
 * expand from the welded front rim toward the back silhouette (clamped), so
 * wider/longer back hair is not clipped by the front outline.
 */
export function shellGeometry(core: ShellCore, photo: BackPhoto, align: BackAlign = DEFAULT_BACK_ALIGN) {
  const { rim, rimZ, cx, cy, rz, size } = core;
  const { box, fg, width: W, height: H } = photo;
  const bcx = (box.x0 + box.x1) / 2, bcy = (box.y0 + box.y1) / 2;
  const bw = box.x1 - box.x0 + 1, bh = box.y1 - box.y0 + 1;

  // Front silhouette bounding box.
  let fx0 = Infinity, fx1 = -Infinity, fy0 = Infinity, fy1 = -Infinity;
  for (let a = 0; a < ANGLES; a++) {
    const t = (a / ANGLES) * Math.PI * 2;
    fx0 = Math.min(fx0, Math.cos(t) * rim[a]); fx1 = Math.max(fx1, Math.cos(t) * rim[a]);
    fy0 = Math.min(fy0, Math.sin(t) * rim[a]); fy1 = Math.max(fy1, Math.sin(t) * rim[a]);
  }
  const fw = Math.max(1, fx1 - fx0), fh = Math.max(1, fy1 - fy0);
  // Photo px per head px. Geometric mean of the width/height fits: anchoring to
  // max() shrinks the whole head whenever hair changes the aspect, anchoring to
  // one axis clips the other. The mean splits the mismatch — the shell outline
  // expands in the wider dimension and foreground alpha cuts the rest, so no
  // feature is clipped or distorted.
  const fitScale = Math.sqrt((bw / fw) * (bh / fh));
  const scale = fitScale / Math.max(0.2, align.scale);

  // Back silhouette mapped into head px, smoothed and clamped vs the front rim.
  const back = silhouette(
    (x, y) => y >= box.y0 && y <= box.y1 && x >= 0 && x < W && fg[Math.round(y) * W + Math.round(x)] === 1,
    bcx, bcy, Math.hypot(bw, bh) / 2,
  );
  const target = rim.map((r, a) => {
    // Seen from behind, left and right swap: front angle t reads back angle pi-t.
    const mirrored = (ANGLES + ANGLES / 2 - a) % ANGLES;
    const mapped = back[mirrored] / fitScale;
    return r * THREE.MathUtils.clamp(mapped / Math.max(1, r), 0.78, 1.38);
  });
  const smoothTarget = target.map((_, a) => {
    let sum = 0;
    for (let d = -2; d <= 2; d++) sum += target[(a + d + ANGLES) % ANGLES];
    return sum / 5;
  });

  const deepest = Math.min(...rimZ) - rz * 0.85;
  const pos: number[] = [], uvBack: number[] = [], uvFront: number[] = [], blend: number[] = [], fgAlpha: number[] = [], index: number[] = [];
  for (let k = 0; k <= RINGS; k++) {
    const phi = (k / RINGS) * Math.PI / 2;
    const rho = Math.pow(Math.cos(phi), 0.72), s = Math.sin(phi);
    const expand = THREE.MathUtils.smoothstep(k / RINGS, 0, 0.16);
    for (let i = 0; i <= ANGLES; i++) {
      const a = i % ANGLES, t = (a / ANGLES) * Math.PI * 2, dx = Math.cos(t), dy = Math.sin(t);
      const radius = (rim[a] + (smoothTarget[a] - rim[a]) * expand) * rho;
      const x = cx + dx * radius, y = cy + dy * radius;
      pos.push(x, y, rimZ[a] * (1 - s) + deepest * s);
      // Planar mapping: features keep photo proportions; align shifts/scales them.
      const rawPx = bcx - (x - cx + align.dx * fw) * scale;
      const rawPy = bcy + (y - cy - align.dy * fh) * scale;
      let px = rawPx;
      let py = rawPy;
      // Edge-extend: outside the foreground, pull the sample back to the
      // silhouette edge so seams/fringes show hair colour, never background.
      const inFg = (qx: number, qy: number) => qx >= 0 && qx < W && qy >= 0 && qy < H
        && fg[Math.round(qy) * W + Math.round(qx)] === 1;
      if (!inFg(px, py)) {
        let lo = 0, hi = 1;
        for (let it = 0; it < 10; it++) {
          const mid = (lo + hi) / 2;
          if (inFg(bcx + (px - bcx) * mid, bcy + (py - bcy) * mid)) lo = mid; else hi = mid;
        }
        px = bcx + (px - bcx) * lo;
        py = bcy + (py - bcy) * lo;
      }
      uvBack.push(px / W, py / H);
      const inset = 0.97 - (k / RINGS) * 0.3;
      uvFront.push((cx + dx * rim[a] * inset) / size, (cy + dy * rim[a] * inset) / size);
      // Seam blend only on the outermost rings: a wide band washed out edge
      // features (ears, hair edge) under smeared front texture.
      blend.push(k === 0 ? 0.8 : k === 1 ? 0.3 : k === 2 ? 0.1 : 0);
      // Foreground alpha: photo background on the shell is cut away, so the
      // visible outline is the back photo's own silhouette, not a bg smear.
      // Weld rings stay opaque to keep the seam closed.
      let fgSum = 0;
      for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
        const sx = Math.round(rawPx) + ox, sy = Math.round(rawPy) + oy;
        if (sx >= 0 && sx < W && sy >= 0 && sy < H) fgSum += fg[sy * W + sx];
      }
      fgAlpha.push(k <= 1 ? 1 : fgSum / 9);
    }
  }
  for (let k = 0; k < RINGS; k++) {
    for (let i = 0; i < ANGLES; i++) {
      const a = k * (ANGLES + 1) + i, b = a + ANGLES + 1;
      index.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  return { pos, uvBack, uvFront, blend, fgAlpha, index, fitScale, target: smoothTarget, angles: ANGLES, rings: RINGS };
}

export interface FrontBoundaryPoint { x: number; y: number; z: number }

/**
 * Welded-topology stats: coincident vertices (seam duplicates, collapsed pole
 * ring) are merged by rounded position, then every undirected edge is counted.
 * A closed manifold has every edge shared by exactly 2 triangles.
 */
export function meshTopologyStats(pos: ArrayLike<number>, index: ArrayLike<number>) {
  const weld = new Map<string, number>();
  const id: number[] = [];
  for (let v = 0; v < pos.length / 3; v++) {
    const key = `${Math.round(pos[v * 3] * 10)},${Math.round(pos[v * 3 + 1] * 10)},${Math.round(pos[v * 3 + 2] * 10)}`;
    if (!weld.has(key)) weld.set(key, weld.size);
    id.push(weld.get(key)!);
  }
  const edges = new Map<string, number>();
  let triangles = 0, degenerate = 0;
  for (let t = 0; t < index.length; t += 3) {
    const [a, b, c] = [id[index[t]], id[index[t + 1]], id[index[t + 2]]];
    if (a === b || b === c || a === c) { degenerate++; continue; }
    triangles++;
    for (const [p, q] of [[a, b], [b, c], [c, a]] as const) {
      const key = p < q ? `${p}_${q}` : `${q}_${p}`;
      edges.set(key, (edges.get(key) ?? 0) + 1);
    }
  }
  let boundaryEdges = 0, nonManifoldEdges = 0;
  for (const n of edges.values()) {
    if (n === 1) boundaryEdges++;
    else if (n !== 2) nonManifoldEdges++;
  }
  return { vertices: weld.size, triangles, degenerate, boundaryEdges, nonManifoldEdges };
}

const BRIDGE_RINGS = 6;

/**
 * One closed head, not two separated shells. The back shell alone left three
 * gaps: (1) its rim follows the mask silhouette while the front mesh ends at
 * its own outer ring — different outlines, so from the side the two shells
 * floated apart with background between them; (2) alpha cutouts in either
 * shell showed straight through the hollow interior; (3) nothing capped the
 * volume. This appends, in the same geometry/draw:
 *  - a side bridge band stitching the front mesh's actual outer-ring boundary
 *    (resampled by angle) to the back rim, bulging outward for side volume,
 *    texture blending front -> back across the band;
 *  - an interior fill: a closed, slightly inset ellipsoid (hair-toned,
 *    darkened) so any remaining alpha hole reads as solid head interior,
 *    never background or a hollow shell.
 * The bridge's front ring is coincident with the front mesh boundary, so
 * front + bridge + back form one watertight surface (see meshTopologyStats:
 * the only boundary edges left are that shared front ring).
 */
export function unifiedShellGeometry(
  core: ShellCore, photo: BackPhoto, align: BackAlign, frontBoundary: FrontBoundaryPoint[],
) {
  const base = shellGeometry(core, photo, align);
  const { cx, cy, rz, size } = core;
  const pos = [...base.pos], uvBack = [...base.uvBack], uvFront = [...base.uvFront];
  const blend = [...base.blend], fgAlpha = [...base.fgAlpha], index = [...base.index];
  const fill = new Array(pos.length / 3).fill(0);

  // Front boundary sampled along its cyclic polygon loop without polar-angle scramble.
  const N = frontBoundary.length;
  const frontAt = (t: number): FrontBoundaryPoint => {
    if (!N) {
      const a = Math.round(((t / (Math.PI * 2)) % 1 + 1) % 1 * ANGLES) % ANGLES;
      return { x: cx + Math.cos(t) * core.rim[a], y: cy + Math.sin(t) * core.rim[a], z: core.rimZ[a] };
    }
    const dx = Math.cos(t), dy = Math.sin(t);
    let bestDist = -1;
    let bestPt: FrontBoundaryPoint | null = null;
    for (let k = 0; k < N; k++) {
      const p1 = frontBoundary[k];
      const p2 = frontBoundary[(k + 1) % N];
      const ex = p2.x - p1.x, ey = p2.y - p1.y;
      const denom = dx * ey - dy * ex;
      if (Math.abs(denom) < 1e-6) continue;
      const u = ((cx - p1.x) * dy - (cy - p1.y) * dx) / denom;
      const dist = ((p1.x - cx) * ey - (p1.y - cy) * ex) / denom;
      if (u >= -1e-4 && u <= 1 + 1e-4 && dist > 0) {
        if (bestDist < 0 || dist > bestDist) {
          const uClamped = Math.max(0, Math.min(1, u));
          bestDist = dist;
          bestPt = {
            x: p1.x + ex * uClamped,
            y: p1.y + ey * uClamped,
            z: p1.z + (p2.z - p1.z) * uClamped,
          };
        }
      }
    }
    if (bestPt) return bestPt;
    // Fallback: closest point by angular distance along the loop
    let bestAngleDiff = Infinity;
    let fallbackPt = frontBoundary[0];
    for (let k = 0; k < N; k++) {
      const pt = frontBoundary[k];
      const ang = Math.atan2(pt.y - cy, pt.x - cx);
      let diff = Math.abs(ang - t);
      while (diff > Math.PI) diff = Math.abs(diff - Math.PI * 2);
      if (diff < bestAngleDiff) {
        bestAngleDiff = diff;
        fallbackPt = pt;
      }
    }
    return fallbackPt;
  };

  // Bridge rings: ring 0 = front boundary (coincident with the front mesh),
  // last ring = back rim (shared indices with the shell's ring 0).
  const bridgeStart = pos.length / 3;
  const stride = ANGLES + 1;
  for (let k = 0; k < BRIDGE_RINGS; k++) {
    const t = k / BRIDGE_RINGS; // 0 front boundary .. <1 approaching back rim
    const ease = t * t * (3 - 2 * t);
    for (let i = 0; i <= ANGLES; i++) {
      const a = i % ANGLES, ang = (a / ANGLES) * Math.PI * 2;
      const f = frontAt(ang);
      const bx = base.pos[a * 3], by = base.pos[a * 3 + 1], bz = base.pos[a * 3 + 2];
      // Outward bulge mid-band: the side of the head has volume, not a cone.
      const bulge = Math.sin(Math.PI * t) * 0.05 * core.rim[a];
      pos.push(
        f.x + (bx - f.x) * ease + Math.cos(ang) * bulge,
        f.y + (by - f.y) * ease + Math.sin(ang) * bulge,
        f.z + (bz - f.z) * ease - Math.sin(Math.PI * t) * rz * 0.06,
      );
      uvBack.push(base.uvBack[a * 2], base.uvBack[a * 2 + 1]);
      uvFront.push(f.x / size, f.y / size);
      blend.push(1 - ease); // front texture at the stitch, back texture at rim
      fgAlpha.push(1);
      fill.push(0);
    }
  }
  for (let k = 0; k < BRIDGE_RINGS; k++) {
    for (let i = 0; i < ANGLES; i++) {
      const a = bridgeStart + k * stride + i;
      const b = k === BRIDGE_RINGS - 1 ? i : bridgeStart + (k + 1) * stride + i;
      const bNext = k === BRIDGE_RINGS - 1 ? i + 1 : b + 1;
      index.push(a, b, a + 1, a + 1, b, bNext);
    }
  }

  // Interior fill: closed smooth 3D volumetric core without planar disc artifacts.
  // Front pole -> smooth expanding ellipsoidal rings -> back pole.
  // Both poles are single vertices + triangle fans so the fill is a closed manifold
  // (boundaryEdges === 0). This seals the hollow between the front/back shells.
  const frontZ = N ? Math.max(...frontBoundary.map((p) => p.z)) : 0;
  const backZ = Math.min(...core.rimZ) - rz * 0.85;
  const cz = (frontZ + backZ) / 2;
  const depthSpan = Math.max(10, Math.abs(frontZ - backZ) / 2);
  const fillStart = pos.length / 3;
  const FILL_STEPS = 16;
  // Intermediate latitude rings only (exclude exact poles; poles are single verts).
  const midRings: { x: number; y: number; z: number }[][] = [];

  for (let j = 1; j < FILL_STEPS; j++) {
    const theta = (j / FILL_STEPS) * Math.PI; // (0, PI) exclusive
    const sinT = Math.sin(theta);
    const cosT = Math.cos(theta);
    const z = cz + cosT * depthSpan * 0.82;
    const radScale = sinT * 0.86;
    midRings.push(Array.from({ length: stride }, (_, i) => {
      const a = i % ANGLES, ang = (a / ANGLES) * Math.PI * 2;
      const f = frontAt(ang);
      const bx = base.pos[a * 3], by = base.pos[a * 3 + 1];
      const refX = cosT >= 0 ? f.x : bx;
      const refY = cosT >= 0 ? f.y : by;
      return {
        x: cx + (refX - cx) * radScale,
        y: cy + (refY - cy) * radScale,
        z,
      };
    }));
  }

  // Front pole (single vertex)
  const frontPoleIdx = pos.length / 3;
  pos.push(cx, cy, cz + depthSpan * 0.82);
  uvBack.push(base.uvBack[base.rings * stride * 2], base.uvBack[base.rings * stride * 2 + 1]);
  uvFront.push(cx / size, cy / size);
  blend.push(0); fgAlpha.push(1); fill.push(1);

  // Mid rings (each still stride = ANGLES+1 verts, last coincides with first)
  for (const ring of midRings) {
    for (const pt of ring) {
      pos.push(pt.x, pt.y, pt.z);
      uvBack.push(base.uvBack[base.rings * stride * 2], base.uvBack[base.rings * stride * 2 + 1]);
      uvFront.push(cx / size, cy / size);
      blend.push(0); fgAlpha.push(1); fill.push(1);
    }
  }

  // Back pole (single vertex)
  const backPoleIdx = pos.length / 3;
  pos.push(cx, cy, cz - depthSpan * 0.82);
  uvBack.push(base.uvBack[base.rings * stride * 2], base.uvBack[base.rings * stride * 2 + 1]);
  uvFront.push(cx / size, cy / size);
  blend.push(0); fgAlpha.push(1); fill.push(1);

  const midStart = frontPoleIdx + 1;
  // Fan: front pole -> first mid ring (use a .. a+1, same as original side winding)
  if (midRings.length > 0) {
    for (let i = 0; i < ANGLES; i++) {
      const a = midStart + i;
      index.push(frontPoleIdx, a, a + 1);
    }
  }
  // Side walls between consecutive mid rings
  for (let j = 0; j < midRings.length - 1; j++) {
    for (let i = 0; i < ANGLES; i++) {
      const a = midStart + j * stride + i;
      const b = midStart + (j + 1) * stride + i;
      index.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  // Fan: last mid ring -> back pole
  if (midRings.length > 0) {
    const lastRing = midStart + (midRings.length - 1) * stride;
    for (let i = 0; i < ANGLES; i++) {
      index.push(lastRing + i, backPoleIdx, lastRing + i + 1);
    }
  }

  const fanTris = midRings.length > 0 ? ANGLES * 2 * 3 : 0;
  const sideTris = Math.max(0, midRings.length - 1) * ANGLES * 6;
  const fillTris = fanTris + sideTris;

  return {
    ...base, pos, uvBack, uvFront, blend, fgAlpha, index, fill,
    bridgeRings: BRIDGE_RINGS, bridgeStart, fillStart,
    topology: meshTopologyStats(pos, index),
    fillTopology: meshTopologyStats(
      pos.slice(fillStart * 3),
      index.slice(index.length - fillTris).map((v) => v - fillStart),
    ),
  };
}

export function buildBackShell(input: ShellInput, photo: BackPhoto, align: BackAlign = DEFAULT_BACK_ALIGN) {
  const { front, cx, cy, rz, relief } = input;
  const size = input.mask.width;
  const read = (canvas: HTMLCanvasElement) => {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const x = c.getContext('2d', { willReadFrequently: true })!;
    x.drawImage(canvas, 0, 0, size, size);
    return x.getImageData(0, 0, size, size).data;
  };
  const mask = read(input.mask), face = read(input.face);
  const at = (x: number, y: number) =>
    (Math.max(0, Math.min(size - 1, Math.round(y))) * size + Math.max(0, Math.min(size - 1, Math.round(x)))) * 4;
  const rim = silhouette((x, y) => mask[at(x, y) + 3] > 128, cx, cy, Math.max(input.rx, input.ry) * 1.7);

  // Seam depth follows the front mesh's outer ring (outerMix = 1), its real edge,
  // interpolated by angle and lightly smoothed.
  const ring: [number, number][] = [];
  for (let v = 0; v < front.length; v += 5) {
    if (front[v + 4] > 0.99) ring.push([Math.atan2(front[v + 1] - cy, front[v] - cx), front[v + 2] * relief]);
  }
  ring.sort((a, b) => a[0] - b[0]);
  const ringZ = (t: number) => {
    if (!ring.length) return 0;
    const angle = t > Math.PI ? t - Math.PI * 2 : t;
    let n = ring.findIndex((p) => p[0] >= angle);
    if (n < 0) n = 0;
    const a = ring[(n + ring.length - 1) % ring.length], b = ring[n];
    const turn = Math.PI * 2;
    const span = (b[0] - a[0] + turn) % turn;
    return span ? a[1] + (b[1] - a[1]) * (((angle - a[0] + turn) % turn) / span) : b[1];
  };
  const raw = rim.map((_, i) => ringZ((i / ANGLES) * Math.PI * 2));
  const rimZ = raw.map((_, i) => {
    let sum = 0;
    for (let d = -3; d <= 3; d++) sum += raw[(i + d + ANGLES) % ANGLES];
    return sum / 7 - rz * 0.02;
  });

  // Front mesh outer ring (outerMix = 1) in ring order: the bridge stitches to it.
  const frontBoundary: FrontBoundaryPoint[] = [];
  for (let v = 0; v < front.length; v += 5) {
    if (front[v + 4] > 0.99) frontBoundary.push({ x: front[v], y: front[v + 1], z: front[v + 2] * relief });
  }
  const geo = unifiedShellGeometry({ rim, rimZ, cx, cy, rz, size }, photo, align, frontBoundary);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(geo.pos, 3));
  geometry.setAttribute('aUvBack', new THREE.Float32BufferAttribute(geo.uvBack, 2));
  geometry.setAttribute('aUvFront', new THREE.Float32BufferAttribute(geo.uvFront, 2));
  geometry.setAttribute('aBlend', new THREE.Float32BufferAttribute(geo.blend, 1));
  geometry.setAttribute('aFg', new THREE.Float32BufferAttribute(geo.fgAlpha, 1));
  geometry.setAttribute('aFill', new THREE.Float32BufferAttribute(geo.fill, 1));
  geometry.setIndex(geo.index);

  // Match exposure and white balance along the seam, sampling just inside it
  // (ring 4) where the back texture is foreground, not background.
  const { width: W, height: H } = photo;
  const rimBack = [0, 0, 0], rimFront = [0, 0, 0];
  let samples = 0;
  for (let a = 0; a < ANGLES; a++) {
    const v = 4 * (ANGLES + 1) + a;
    const px = Math.round(geo.uvBack[v * 2] * W), py = Math.round(geo.uvBack[v * 2 + 1] * H);
    if (px < 0 || px >= W || py < 0 || py >= H || photo.fg[py * W + px] !== 1) continue;
    const t = (a / ANGLES) * Math.PI * 2;
    const fx = cx + Math.cos(t) * rim[a] * 0.9, fy = cy + Math.sin(t) * rim[a] * 0.9;
    for (let c = 0; c < 3; c++) {
      rimBack[c] += photo.rgba[(py * W + px) * 4 + c];
      rimFront[c] += face[at(fx, fy) + c];
    }
    samples++;
  }
  const gain = new THREE.Vector3().fromArray(
    [0, 1, 2].map((c) => (samples > 8
      ? THREE.MathUtils.clamp(rimFront[c] / Math.max(1, rimBack[c]), 0.75, 1.33)
      : 1)),
  );
  return { geometry, gain };
}

const VERT = `
attribute vec2 aUvBack, aUvFront;
attribute float aBlend;
attribute float aFg;
attribute float aFill;
uniform vec3 uPivot;
uniform mat3 uRot;
uniform vec4 uCrop;
varying vec2 vBack, vFront;
varying float vBlend;
varying float vFg;
varying float vFill;
void main() {
  vec3 w = uPivot + uRot * (position - uPivot);
  vec3 local = vec3((w.x - uCrop.x) / uCrop.z, -(w.y - uCrop.y) / uCrop.w, (w.z - uPivot.z) / uCrop.z);
  vBack = aUvBack;
  vFront = aUvFront;
  vBlend = aBlend;
  vFg = aFg;
  vFill = aFill;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(local, 1.0);
}`;

const FRAG = `
uniform sampler2D uBack, uFace;
uniform vec3 uGain;
varying vec2 vBack, vFront;
varying float vBlend;
varying float vFg;
varying float vFill;
void main() {
  vec3 rgb = mix(texture2D(uBack, vBack).rgb * uGain, texture2D(uFace, vFront).rgb, vBlend);
  // Interior fill: solid darkened hair tone, so gaps read as head interior.
  rgb = mix(rgb, rgb * 0.45, vFill);
  gl_FragColor = vec4(rgb, 1.0);
}`;

/** `shared` are the front mesh's pose uniforms, so both halves turn as one head. */
export function createBackMesh(shared: Record<'uPivot' | 'uRot' | 'uCrop' | 'uFace', THREE.IUniform>) {
  const uniforms = { ...shared, uBack: { value: null as THREE.Texture | null }, uGain: { value: new THREE.Vector3(1, 1, 1) } };
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.ShaderMaterial({
    uniforms, vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide, toneMapped: false, transparent: true,
  }));
  mesh.frustumCulled = false;
  mesh.renderOrder = 9; // after body, before front mesh (10): one closed head
  mesh.visible = false;
  return {
    mesh,
    set(input: ShellInput | null, photo: BackPhoto | null, align: BackAlign = DEFAULT_BACK_ALIGN) {
      mesh.visible = Boolean(input && photo);
      if (!input || !photo) return;
      const { geometry, gain } = buildBackShell(input, photo, align);
      mesh.geometry.dispose();
      mesh.geometry = geometry;
      uniforms.uGain.value.copy(gain);
      uniforms.uBack.value?.dispose();
      const t = new THREE.DataTexture(new Uint8Array(photo.rgba), photo.width, photo.height);
      // Mipmaps keep hair detail from shimmering/aliasing at glancing angles.
      t.generateMipmaps = true;
      t.minFilter = THREE.LinearMipmapLinearFilter;
      t.magFilter = THREE.LinearFilter;
      t.anisotropy = 4;
      t.needsUpdate = true;
      uniforms.uBack.value = t;
    },
    dispose() {
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
      uniforms.uBack.value?.dispose();
    },
  };
}
